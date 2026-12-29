#import "BMPreview.h"
#import <dlfcn.h>

// HIServices exports these mappings, though they aren't part of the public AX API.
// Without them, keep regular AX windows usable and skip remote-token / capture paths.
extern AXError _AXUIElementGetWindow(AXUIElementRef, CGWindowID *) __attribute__((weak_import));
extern AXUIElementRef _AXUIElementCreateWithRemoteToken(CFDataRef) __attribute__((weak_import));

typedef int BMCGSConnectionID;
typedef BMCGSConnectionID (*BMSLSMainConnectionIDFn)(void);
typedef CFArrayRef (*BMSLSCopySpacesForWindowsFn)(BMCGSConnectionID, int, CFArrayRef);
typedef CGError (*BMSLSWindowIsOrderedInFn)(BMCGSConnectionID, CGWindowID, Boolean *);
typedef CGError (*BMSLPSSetFrontProcessWithOptionsFn)(const ProcessSerialNumber *, CGWindowID, uint32_t);
typedef CGError (*BMSLPSPostEventRecordToFn)(const ProcessSerialNumber *, uint8_t *);
typedef OSStatus (*BMGetProcessForPIDFn)(pid_t, ProcessSerialNumber *);

static BMSLSMainConnectionIDFn bmSLSMainConnectionID;
static BMSLSCopySpacesForWindowsFn bmSLSCopySpacesForWindows;
static BMSLSWindowIsOrderedInFn bmSLSWindowIsOrderedIn;
static BMSLPSSetFrontProcessWithOptionsFn bmSLPSSetFrontProcessWithOptions;
static BMSLPSPostEventRecordToFn bmSLPSPostEventRecordTo;
static BMGetProcessForPIDFn bmGetProcessForPID;

static void BMLoadSkyLight(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        void *sl = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY);
        if (sl) {
            bmSLSMainConnectionID = (BMSLSMainConnectionIDFn)dlsym(sl, "SLSMainConnectionID");
            bmSLSCopySpacesForWindows = (BMSLSCopySpacesForWindowsFn)dlsym(sl, "SLSCopySpacesForWindows");
            bmSLSWindowIsOrderedIn = (BMSLSWindowIsOrderedInFn)dlsym(sl, "SLSWindowIsOrderedIn");
            bmSLPSSetFrontProcessWithOptions =
                (BMSLPSSetFrontProcessWithOptionsFn)dlsym(sl, "_SLPSSetFrontProcessWithOptions");
            bmSLPSPostEventRecordTo = (BMSLPSPostEventRecordToFn)dlsym(sl, "SLPSPostEventRecordTo");
        }
        void *hi = dlopen(
            "/System/Library/Frameworks/ApplicationServices.framework/Frameworks/HIServices.framework/HIServices",
            RTLD_LAZY);
        if (hi) {
            bmGetProcessForPID = (BMGetProcessForPIDFn)dlsym(hi, "GetProcessForPID");
        }
    });
}

static BOOL BMWindowIsOrderedInSpace(CGWindowID wid) {
    if (wid == kCGNullWindowID) return NO;
    BMLoadSkyLight();
    if (!bmSLSMainConnectionID || !bmSLSCopySpacesForWindows) return NO;
    BMCGSConnectionID cid = bmSLSMainConnectionID();
    if (!cid) return NO;
    // Closed windows kept alive offscreen (e.g. WeChat after Cmd+W) may still report
    // their previous Space ID, but WindowServer marks them as ordered out.
    if (bmSLSWindowIsOrderedIn) {
        Boolean orderedIn = false;
        if (bmSLSWindowIsOrderedIn(cid, wid, &orderedIn) == kCGErrorSuccess && !orderedIn)
            return NO;
    }
    NSArray *spaces = CFBridgingRelease(bmSLSCopySpacesForWindows(cid, 0x7, (__bridge CFArrayRef)@[@(wid)]));
    return spaces.count > 0;
}

static BOOL BMFocusWindowWithSkyLight(pid_t pid, CGWindowID wid) {
    if (pid <= 0 || wid == kCGNullWindowID) return NO;
    BMLoadSkyLight();
    if (!bmGetProcessForPID || !bmSLPSSetFrontProcessWithOptions || !bmSLPSPostEventRecordTo) return NO;
    ProcessSerialNumber psn = {0, 0};
    if (bmGetProcessForPID(pid, &psn) != noErr) return NO;
    // kCPSUserGenerated = 0x200 switches to the target window's Space and activates only that window.
    if (bmSLPSSetFrontProcessWithOptions(&psn, wid, 0x200) != kCGErrorSuccess) return NO;
    // Deliver the WindowServer make-key-window event pair so keyboard focus lands on `wid`.
    uint8_t bytes[0xf8];
    memset(bytes, 0, sizeof(bytes));
    bytes[0x04] = 0xf8;
    bytes[0x3a] = 0x10;
    memcpy(bytes + 0x3c, &wid, sizeof(uint32_t));
    memset(bytes + 0x20, 0xff, 0x10);
    bytes[0x08] = 0x01;
    bmSLPSPostEventRecordTo(&psn, bytes);
    bytes[0x08] = 0x02;
    bmSLPSPostEventRecordTo(&psn, bytes);
    return YES;
}

@interface BMWindow ()
// AXUIElement is a CF type. ARC retains the bridged object past the AXWindows array.
@property(nonatomic, strong) id element;
@property(nonatomic) BOOL mainWindow;
@property(nonatomic) NSUInteger zOrder;
@property(nonatomic) NSUInteger recentOrder;
@end

@implementation BMWindow
// Ranking and panel state belong to one presentation, not to the AX cache.
- (BMWindow *)snapshotCopy {
    BMWindow *other = [BMWindow new];
    other.pid = self.pid;
    other.windowID = self.windowID;
    other.app = self.app;
    other.element = self.element;
    other.title = self.title;
    other.minimized = self.minimized;
    other.mainWindow = self.mainWindow;
    other.focused = self.focused;
    return other;
}
@end

// Only the serial window queue touches this cache. WindowServer still supplies
// fresh IDs and stacking order, even on consecutive invocations of Cmd-Tab.
@interface BMAppSnapshot : NSObject
@property(nonatomic, strong) NSRunningApplication *app;
@property(nonatomic, copy) NSArray<BMWindow *> *windows;
@property(nonatomic, copy) NSArray *signature;
@property(nonatomic) NSTimeInterval created;
@end
@implementation BMAppSnapshot
@end
static NSMutableDictionary<NSNumber *, BMAppSnapshot *> *appSnapshots;
// Cache AXUIElement handles by pid -> windowID so windows in other Spaces can be
// queried without repeating remote-token scans. Entries are pruned against CGWindowList.
static NSMutableDictionary<NSNumber *, NSMutableDictionary<NSNumber *, id> *> *knownElementsByPID;
static NSArray<NSRunningApplication *> *desktopApps;
static NSTimeInterval desktopAppsReadAt;

// Serialize snapshots, focus history and writes. A query following an action must
// see the write, including when the switcher is released and reopened quickly.
static dispatch_queue_t BMWindowQueue(void) {
    static dispatch_queue_t queue;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        queue = dispatch_queue_create("com.yee.bettermac.windows",
            dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INITIATED, 0));
    });
    return queue;
}

static const float BMReadTimeout = 0.045f;
static const float BMActionTimeout = 0.15f;
static const NSTimeInterval BMSnapshotLifetime = 1.5;

static AXUIElementRef BMCreateAppElement(pid_t pid, float timeout) CF_RETURNS_RETAINED;
static AXUIElementRef BMCreateAppElement(pid_t pid, float timeout) {
    AXUIElementRef root = AXUIElementCreateApplication(pid);
    if (root && AXUIElementSetMessagingTimeout(root, timeout) != kAXErrorSuccess) {
        CFRelease(root);
        return NULL;
    }
    return root;
}

static BOOL BMIsElement(id value) {
    return value && CFGetTypeID((__bridge CFTypeRef)value) == AXUIElementGetTypeID();
}

static AXUIElementRef BMElement(id value, pid_t pid, float timeout) {
    if (!BMIsElement(value)) return NULL;
    AXUIElementRef element = (__bridge AXUIElementRef)value;
    pid_t owner = 0;
    if (AXUIElementGetPid(element, &owner) != kAXErrorSuccess || owner != pid ||
        AXUIElementSetMessagingTimeout(element, timeout) != kAXErrorSuccess) return NULL;
    return element;
}

static id BMAttribute(AXUIElementRef element, CFStringRef name) {
    CFTypeRef value = NULL;
    AXUIElementCopyAttributeValue(element, name, &value);
    return CFBridgingRelease(value);
}

// A missing attribute may be represented by CFNull or an AX error in its slot.
static NSArray *BMAttributes(AXUIElementRef element, NSArray *names, AXError *error) {
    CFArrayRef values = NULL;
    *error = AXUIElementCopyMultipleAttributeValues(element, (__bridge CFArrayRef)names, 0, &values);
    NSArray *result = CFBridgingRelease(values);
    return *error == kAXErrorSuccess && result.count == names.count ? result : nil;
}

static BOOL BMIncludeApp(NSRunningApplication *app, NSSet<NSString *> *excluded) {
    // Avoid asking Launch Services for every menu extra's bundle information.
    if (!app || app.activationPolicy != NSApplicationActivationPolicyRegular) return NO;
    pid_t pid = app.processIdentifier;
    NSString *bundle = app.bundleIdentifier;
    return pid > 0 && pid != NSProcessInfo.processInfo.processIdentifier && !app.terminated &&
           ![bundle isEqualToString:@"com.yee.bettermac"] && !(bundle && [excluded containsObject:bundle]);
}

// Keep only AX identities, never titles, images or old snapshots. This also
// distinguishes two windows with identical titles when CG metadata is absent.
static NSMutableArray *recentElements;
static NSMutableArray<NSNumber *> *recentWindowIDs;
static NSSet<NSString *> *trackedExclusions;
static id activationObserver;
static NSRunningApplication *observedApp;
static id focusObserver;

static CGWindowID BMWindowNumber(AXUIElementRef element) {
    CGWindowID number = kCGNullWindowID;
    if (!_AXUIElementGetWindow || _AXUIElementGetWindow(element, &number) != kAXErrorSuccess)
        return kCGNullWindowID;
    return number;
}

static void BMRememberWindow(id element, CGWindowID windowID) {
    if (BMIsElement(element)) {
        if (!recentElements) recentElements = [NSMutableArray array];
        [recentElements removeObject:element];
        [recentElements insertObject:element atIndex:0];
        if (recentElements.count > 64) [recentElements removeLastObject];
        if (windowID == kCGNullWindowID) {
            windowID = BMWindowNumber((__bridge AXUIElementRef)element);
        }
    }
    if (windowID != kCGNullWindowID) {
        if (!recentWindowIDs) recentWindowIDs = [NSMutableArray array];
        NSNumber *num = @(windowID);
        [recentWindowIDs removeObject:num];
        [recentWindowIDs insertObject:num atIndex:0];
        if (recentWindowIDs.count > 64) [recentWindowIDs removeLastObject];
    }
}

static void BMRemember(id element) {
    BMRememberWindow(element, kCGNullWindowID);
}

static void BMFocusChanged(AXObserverRef observer, AXUIElementRef element,
                           CFStringRef notification, void *context) {
    (void)notification;
    (void)context;
    id source = (__bridge id)observer;
    id window = (__bridge id)element;
    dispatch_async(BMWindowQueue(), ^{
        if (source != focusObserver || !observedApp.active) return;
        // Some apps send the notification on their application AX object.
        AXUIElementRef incoming = BMElement(window, observedApp.processIdentifier, BMReadTimeout);
        if (!incoming) return;
        if ([BMAttribute(incoming, kAXRoleAttribute) isEqual:(__bridge id)kAXApplicationRole]) {
            BMRemember(BMAttribute(incoming, kAXFocusedWindowAttribute));
        } else {
            BMRemember(window);
        }
    });
}

// Only the frontmost app needs a focus observer. Releasing the old AXObserver
// also removes its run loop source. All remote AX calls stay on the worker.
static void BMObserveFrontApp(void) {
    if (!activationObserver) return;
    NSRunningApplication *app = NSWorkspace.sharedWorkspace.frontmostApplication;
    [appSnapshots removeObjectForKey:@(app.processIdentifier)];
    if ([app isEqual:observedApp] && focusObserver) return;
    focusObserver = nil;
    observedApp = nil;
    if (!BMIncludeApp(app, trackedExclusions)) return;

    pid_t pid = app.processIdentifier;
    AXUIElementRef root = BMCreateAppElement(pid, BMReadTimeout);
    if (!root) return;
    AXObserverRef observer = NULL;
    if (AXObserverCreate(pid, BMFocusChanged, &observer) == kAXErrorSuccess) {
        if (AXObserverAddNotification(observer, root, kAXFocusedWindowChangedNotification, NULL) == kAXErrorSuccess) {
            focusObserver = (__bridge id)observer;
            observedApp = app;
            CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(observer), kCFRunLoopCommonModes);
        }
        CFRelease(observer);
    }
    id focused = BMAttribute(root, kAXFocusedWindowAttribute);
    if (app.active) BMRemember(focused);
    CFRelease(root);
}

static void BMTrackFocus(NSSet<NSString *> *excluded) {
    if (!activationObserver) {
        activationObserver = [NSWorkspace.sharedWorkspace.notificationCenter
            addObserverForName:NSWorkspaceDidActivateApplicationNotification object:nil queue:nil
            usingBlock:^(NSNotification *note) {
                (void)note;
                dispatch_async(BMWindowQueue(), ^{ BMObserveFrontApp(); });
            }];
    }
    if (![trackedExclusions isEqualToSet:excluded]) {
        trackedExclusions = excluded;
        focusObserver = nil;
        observedApp = nil;
        recentElements = nil;
        recentWindowIDs = nil;
    }
    BMObserveFrontApp();
}

// Configuration can start tracking before the first chord, and must release
// the observer and retained AX identities when keyboard switching is disabled.
void BMConfigureWindowTracking(bool enabled, NSSet<NSString *> *excluded) {
    NSSet *filter = [excluded copy];
    dispatch_async(BMWindowQueue(), ^{
        [appSnapshots removeAllObjects];
        desktopApps = nil;
        if (enabled) {
            BMTrackFocus(filter);
        } else {
            if (activationObserver) [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:activationObserver];
            activationObserver = nil;
            focusObserver = nil;
            observedApp = nil;
            trackedExclusions = nil;
            recentElements = nil;
            recentWindowIDs = nil;
        }
    });
}

static NSDictionary<NSNumber *, NSArray<NSDictionary *> *> *BMCandidateCGWindowsByPID(
    NSArray<NSDictionary *> *info, NSSet<NSNumber *> *targetPIDs) {
    NSMutableDictionary<NSNumber *, NSMutableArray<NSDictionary *> *> *grouped = [NSMutableDictionary dictionary];
    for (NSDictionary *row in info) {
        NSNumber *pid = row[(__bridge id)kCGWindowOwnerPID];
        if (!pid || (targetPIDs && ![targetPIDs containsObject:pid])) continue;
        if ([row[(__bridge id)kCGWindowLayer] intValue] != 0) continue;
        NSNumber *alpha = row[(__bridge id)kCGWindowAlpha];
        if (alpha && alpha.doubleValue <= 0.01) continue;
        NSDictionary *bounds = row[(__bridge id)kCGWindowBounds];
        if ([bounds[@"Width"] doubleValue] < 80 || [bounds[@"Height"] doubleValue] < 80) continue;
        if (!row[(__bridge id)kCGWindowNumber]) continue;
        NSMutableArray<NSDictionary *> *list = grouped[pid];
        if (!list) grouped[pid] = list = [NSMutableArray array];
        [list addObject:row];
    }
    return grouped;
}

static void BMPruneKnownElements(NSArray<NSDictionary *> *info) {
    if (!knownElementsByPID) return;
    NSMutableDictionary<NSNumber *, NSMutableSet<NSNumber *> *> *liveByPID = [NSMutableDictionary dictionary];
    for (NSDictionary *row in info) {
        if ([row[(__bridge id)kCGWindowLayer] intValue] != 0) continue;
        NSNumber *pid = row[(__bridge id)kCGWindowOwnerPID];
        NSNumber *wid = row[(__bridge id)kCGWindowNumber];
        if (!pid || !wid) continue;
        NSMutableSet *set = liveByPID[pid];
        if (!set) liveByPID[pid] = set = [NSMutableSet set];
        [set addObject:wid];
    }
    @synchronized (knownElementsByPID) {
        for (NSNumber *pid in [knownElementsByPID allKeys]) {
            NSSet *live = liveByPID[pid];
            if (!live.count) {
                [knownElementsByPID removeObjectForKey:pid];
                continue;
            }
            NSMutableDictionary *entries = knownElementsByPID[pid];
            for (NSNumber *wid in [entries allKeys]) {
                if (![live containsObject:wid]) [entries removeObjectForKey:wid];
            }
            if (!entries.count) [knownElementsByPID removeObjectForKey:pid];
        }
    }
}

static void BMCacheKnownElement(pid_t pid, CGWindowID wid, id value) {
    if (pid <= 0 || wid == kCGNullWindowID || !value) return;
    if (!knownElementsByPID) knownElementsByPID = [NSMutableDictionary dictionary];
    @synchronized (knownElementsByPID) {
        NSNumber *pidKey = @(pid);
        NSMutableDictionary *entries = knownElementsByPID[pidKey];
        if (!entries) knownElementsByPID[pidKey] = entries = [NSMutableDictionary dictionary];
        entries[@(wid)] = value;
    }
}

static id BMLookupKnownElement(pid_t pid, CGWindowID wid) {
    if (pid <= 0 || wid == kCGNullWindowID || !knownElementsByPID) return nil;
    @synchronized (knownElementsByPID) {
        return knownElementsByPID[@(pid)][@(wid)];
    }
}

static BMWindow *BMReadAXWindow(NSRunningApplication *app, id value, pid_t pid,
                                NSTimeInterval deadline, id focusedAttr, id mainAttr,
                                NSArray *attrNames, BOOL *aborted) {
    NSTimeInterval remaining = deadline - NSProcessInfo.processInfo.systemUptime;
    if (remaining <= 0) {
        if (aborted) *aborted = YES;
        return nil;
    }
    AXUIElementRef element = BMElement(value, pid, MIN(BMReadTimeout, remaining));
    if (!element) return nil;
    AXError error = kAXErrorSuccess;
    NSArray *fields = BMAttributes(element, attrNames, &error);
    if (error == kAXErrorCannotComplete) {
        if (aborted) *aborted = YES;
        return nil;
    }
    if (![fields[0] isEqual:(__bridge id)kAXWindowRole]) return nil;
    id subrole = fields[1];
    BOOL standard = [subrole isEqual:(__bridge id)kAXStandardWindowSubrole];
    BOOL dialog = [subrole isEqual:(__bridge id)kAXDialogSubrole] ||
                  [subrole isEqual:(__bridge id)kAXSystemDialogSubrole];
    BOOL unspecified = ![subrole isKindOfClass:NSString.class] || [subrole isEqual:(__bridge id)kAXUnknownSubrole];
    if (!standard && !dialog && !(unspecified && BMIsElement(fields[4]))) return nil;

    BMWindow *window = [BMWindow new];
    window.app = app;
    window.pid = pid;
    window.element = value;
    window.windowID = BMWindowNumber(element);
    NSString *title = [fields[2] isKindOfClass:NSString.class] ? fields[2] : nil;
    if (!title.length) title = app.localizedName;
    if (!title.length) title = app.bundleIdentifier;
    window.title = title.length ? title : @"";
    window.minimized = [fields[3] isEqual:@YES];
    window.focused = focusedAttr && [value isEqual:focusedAttr];
    window.mainWindow = mainAttr && [value isEqual:mainAttr];
    return window;
}

static void BMRecoverOtherSpaceWindows(NSRunningApplication *app,
                                       NSArray<NSDictionary *> *cgRows,
                                       NSMutableArray<BMWindow *> *windows,
                                       NSMutableSet<NSNumber *> *coveredWids,
                                       NSTimeInterval deadline,
                                       id focusedAttr,
                                       id mainAttr,
                                       NSArray *attrNames) {
    if (!cgRows.count) return;
    pid_t pid = app.processIdentifier;

    // Only inspect CG windows that aren't already returned by standard AX AND are ordered-in on a Space.
    NSMutableDictionary<NSNumber *, NSDictionary *> *missingRows = [NSMutableDictionary dictionary];
    NSMutableArray<NSNumber *> *missingOrder = [NSMutableArray array];
    for (NSDictionary *row in cgRows) {
        NSNumber *wid = row[(__bridge id)kCGWindowNumber];
        if (!wid || [coveredWids containsObject:wid] || missingRows[wid]) continue;
        if (!BMWindowIsOrderedInSpace(wid.unsignedIntValue)) continue;
        missingRows[wid] = row;
        [missingOrder addObject:wid];
    }
    if (!missingOrder.count) return;

    // 1. Try cached AXUIElement handles first (O(1), ~0.1ms per window).
    NSMutableSet<NSNumber *> *needScan = [NSMutableSet set];
    for (NSNumber *wid in missingOrder) {
        id cached = BMLookupKnownElement(pid, wid.unsignedIntValue);
        if (BMIsElement(cached)) {
            BOOL aborted = NO;
            BMWindow *window = BMReadAXWindow(app, cached, pid, deadline, focusedAttr, mainAttr, attrNames, &aborted);
            if (window && window.windowID == wid.unsignedIntValue) {
                [windows addObject:window];
                [coveredWids addObject:wid];
                [missingRows removeObjectForKey:wid];
                continue;
            }
            if (aborted) return;
        } else if (cached == [NSNull null]) {
            continue;
        }
        [needScan addObject:wid];
    }

    // 2. Discover AXUIElements for uncached cross-Space windows via HIServices remote tokens.
    if (needScan.count > 0 && _AXUIElementCreateWithRemoteToken && _AXUIElementGetWindow) {
        static const uint64_t BMRemoteTokenScanLimit = 2500;
        BOOL finishedFullScan = YES;
        for (uint64_t elemId = 0; elemId < BMRemoteTokenScanLimit && needScan.count > 0; ++elemId) {
            if ((elemId & 31) == 0 && NSProcessInfo.processInfo.systemUptime >= deadline) {
                finishedFullScan = NO;
                break;
            }
            uint8_t buf[20];
            memset(buf, 0, sizeof(buf));
            int32_t p = pid;
            int32_t zero = 0;
            int32_t magic = 0x636f636f;
            memcpy(buf, &p, 4);
            memcpy(buf + 4, &zero, 4);
            memcpy(buf + 8, &magic, 4);
            memcpy(buf + 12, &elemId, 8);
            CFDataRef token = CFDataCreate(kCFAllocatorDefault, buf, sizeof(buf));
            if (!token) continue;
            AXUIElementRef el = _AXUIElementCreateWithRemoteToken(token);
            CFRelease(token);
            if (!el) continue;
            id bridged = CFBridgingRelease(el);
            AXUIElementRef checked = BMElement(bridged, pid, 0.03f);
            if (!checked) continue;
            CGWindowID wid = BMWindowNumber(checked);
            if (wid == kCGNullWindowID) continue;
            NSNumber *widKey = @(wid);
            if (![needScan containsObject:widKey]) continue;
            BOOL aborted = NO;
            BMWindow *window = BMReadAXWindow(app, bridged, pid, deadline, focusedAttr, mainAttr, attrNames, &aborted);
            if (window && window.windowID == wid) {
                BMCacheKnownElement(pid, wid, bridged);
                [windows addObject:window];
                [coveredWids addObject:widKey];
                [needScan removeObject:widKey];
                [missingRows removeObjectForKey:widKey];
            }
            if (aborted) {
                finishedFullScan = NO;
                break;
            }
        }
        if (finishedFullScan) {
            for (NSNumber *wid in needScan) {
                BMCacheKnownElement(pid, wid.unsignedIntValue, [NSNull null]);
            }
        }
    }

    // 3. Fallback for cross-Space windows belonging to apps that don't expose remote AX tokens
    //    (e.g. WeChat in an inactive Space). SkyLight can still focus them by CGWindowID.
    for (NSNumber *wid in missingOrder) {
        NSDictionary *row = missingRows[wid];
        if (!row) continue;
        NSDictionary *bounds = row[(__bridge id)kCGWindowBounds];
        if ([bounds[@"Width"] doubleValue] < 200 || [bounds[@"Height"] doubleValue] < 200) continue;
        NSString *cgTitle = [row[(__bridge id)kCGWindowName] isKindOfClass:NSString.class]
            ? row[(__bridge id)kCGWindowName] : nil;
        if (!cgTitle.length && windows.count > 0) continue;
        BMWindow *window = [BMWindow new];
        window.app = app;
        window.pid = pid;
        window.element = nil;
        window.windowID = wid.unsignedIntValue;
        NSString *title = cgTitle.length ? cgTitle : app.localizedName;
        if (!title.length) title = app.bundleIdentifier;
        window.title = title.length ? title : @"";
        window.minimized = NO;
        window.focused = NO;
        window.mainWindow = NO;
        [windows addObject:window];
        [coveredWids addObject:wid];
    }
}

static NSArray<BMWindow *> *BMReadApp(NSRunningApplication *app, NSTimeInterval deadline,
                                      NSArray<NSDictionary *> *cgRows, BOOL *complete) {
    *complete = NO;
    pid_t pid = app.processIdentifier;
    // Some apps initialize accessibility on the first request. Give the root
    // query room within this scan's budget, without retrying every window.
    NSTimeInterval remaining = deadline - NSProcessInfo.processInfo.systemUptime;
    if (remaining <= 0) return @[];
    AXUIElementRef root = BMCreateAppElement(pid, MIN(0.145, remaining));
    if (!root) return @[];
    AXError error;
    NSArray *attrs = BMAttributes(root, @[(__bridge id)kAXWindowsAttribute,
                                          (__bridge id)kAXFocusedWindowAttribute,
                                          (__bridge id)kAXMainWindowAttribute], &error);
    CFRelease(root);

    NSArray *names = @[(__bridge id)kAXRoleAttribute, (__bridge id)kAXSubroleAttribute,
                       (__bridge id)kAXTitleAttribute, (__bridge id)kAXMinimizedAttribute,
                       (__bridge id)kAXCloseButtonAttribute];
    NSMutableArray<BMWindow *> *windows = [NSMutableArray array];
    NSMutableSet<NSNumber *> *coveredWids = [NSMutableSet set];
    id focusedAttr = attrs ? attrs[1] : nil;
    id mainAttr = attrs ? attrs[2] : nil;

    if (attrs) {
        // Query the key window first, even if a partial AXWindows response omits it.
        NSMutableOrderedSet *elements = [NSMutableOrderedSet orderedSet];
        if (BMIsElement(focusedAttr)) [elements addObject:focusedAttr];
        if (BMIsElement(mainAttr)) [elements addObject:mainAttr];
        if ([attrs[0] isKindOfClass:NSArray.class]) [elements addObjectsFromArray:attrs[0]];
        for (id value in elements) {
            BOOL aborted = NO;
            BMWindow *window = BMReadAXWindow(app, value, pid, deadline, focusedAttr, mainAttr, names, &aborted);
            if (aborted) return windows;
            if (!window) continue;
            if (window.windowID != kCGNullWindowID) {
                BMCacheKnownElement(pid, window.windowID, value);
                [coveredWids addObject:@(window.windowID)];
            }
            [windows addObject:window];
        }
    }

    BMRecoverOtherSpaceWindows(app, cgRows, windows, coveredWids, deadline, focusedAttr, mainAttr, names);
    if (attrs || windows.count > 0) *complete = YES;
    return windows;
}

static NSArray<BMWindow *> *BMOrderWindows(NSArray<BMWindow *> *windows, NSArray<NSDictionary *> *info,
                                            pid_t frontPID) {
    NSMutableDictionary<NSNumber *, NSNumber *> *positions = [NSMutableDictionary dictionary];
    [info enumerateObjectsUsingBlock:^(NSDictionary *item, NSUInteger index, BOOL *stop) {
        (void)stop;
        NSNumber *number = item[(__bridge id)kCGWindowNumber];
        if (number) positions[number] = @(index);
    }];
    NSMutableArray<BMWindow *> *result = [NSMutableArray array];
    NSMutableDictionary<NSNumber *, BMWindow *> *owners = [NSMutableDictionary dictionary];
    BMWindow *focused = nil;
    BMWindow *main = nil;
    BMWindow *front = nil;
    for (BMWindow *window in windows) {
        NSNumber *number = @(window.windowID);
        NSNumber *position = positions[number];
        NSDictionary *item = position ? info[position.unsignedIntegerValue] : nil;
        window.zOrder = NSNotFound;
        if (!window.windowID || [item[(__bridge id)kCGWindowOwnerPID] intValue] != window.pid) {
            window.windowID = kCGNullWindowID;
        } else {
            if ([item[(__bridge id)kCGWindowLayer] intValue] != 0) continue;
            // Some apps expose several AX objects for one backing window (tabs).
            // BMReadApp puts the focused/main AX element first. Keep that
            // representative, without collapsing distinct windows of one PID.
            if (owners[number]) continue;
            owners[number] = window;
            if ([item[(__bridge id)kCGWindowIsOnscreen] boolValue]) window.zOrder = position.unsignedIntegerValue;
        }
        if (window.pid == frontPID && !window.minimized && !window.app.hidden) {
            if (window.focused) focused = window;
            if (window.mainWindow) main = window;
            if (window.zOrder != NSNotFound && (!front || window.zOrder < front.zOrder)) front = window;
        }
        window.focused = NO;
        NSUInteger recent = NSNotFound;
        if (recentElements && window.element) recent = [recentElements indexOfObject:window.element];
        if (recent == NSNotFound && recentWindowIDs && window.windowID != kCGNullWindowID)
            recent = [recentWindowIDs indexOfObject:@(window.windowID)];
        window.recentOrder = recent;
        [result addObject:window];
    }
    // An excluded panel or a sheet may be key. Prefer its app's main document
    // and use the top visible window only if AX supplies neither candidate.
    if (!focused) focused = main ? main : front;
    focused.focused = YES;
    if (focused) BMRememberWindow(focused.element, focused.windowID);
    [result sortWithOptions:NSSortStable usingComparator:^NSComparisonResult(BMWindow *a, BMWindow *b) {
        if (a.focused != b.focused) return a.focused ? NSOrderedAscending : NSOrderedDescending;
        if (a.recentOrder != b.recentOrder) return a.recentOrder < b.recentOrder ? NSOrderedAscending : NSOrderedDescending;
        if (a.zOrder != b.zOrder) return a.zOrder < b.zOrder ? NSOrderedAscending : NSOrderedDescending;
        return NSOrderedSame;
    }];
    return [result copy];
}

static NSDictionary *BMWindowSignatures(NSArray<NSDictionary *> *info) {
    NSMutableDictionary *signatures = [NSMutableDictionary dictionary];
    for (NSDictionary *row in info) {
        if ([row[(__bridge id)kCGWindowLayer] intValue] != 0) continue;
        NSNumber *pid = row[(__bridge id)kCGWindowOwnerPID];
        NSNumber *number = row[(__bridge id)kCGWindowNumber];
        if (!pid || !number) continue;
        NSMutableArray *signature = signatures[pid];
        if (!signature) signatures[pid] = signature = [NSMutableArray array];
        [signature addObject:number];
        [signature addObject:row[(__bridge id)kCGWindowIsOnscreen] ?: @NO];
        [signature addObject:row[(__bridge id)kCGWindowName] ?: @""];
    }
    return signatures;
}

static NSArray<BMWindow *> *BMSnapshot(pid_t onlyPID, NSSet<NSString *> *excluded) {
    NSWorkspace *workspace = NSWorkspace.sharedWorkspace;
    NSMutableArray<NSRunningApplication *> *apps = [NSMutableArray array];
    if (onlyPID) {
        NSRunningApplication *app = [NSRunningApplication runningApplicationWithProcessIdentifier:onlyPID];
        if (BMIncludeApp(app, excluded)) [apps addObject:app];
    } else {
        NSRunningApplication *front = workspace.frontmostApplication;
        NSTimeInterval now = NSProcessInfo.processInfo.systemUptime;
        if (!desktopApps || now - desktopAppsReadAt >= BMSnapshotLifetime || (front && ![desktopApps containsObject:front])) {
            NSMutableArray *regular = [NSMutableArray array];
            for (NSRunningApplication *app in workspace.runningApplications) {
                if (app.activationPolicy == NSApplicationActivationPolicyRegular) [regular addObject:app];
            }
            desktopApps = [regular copy];
            desktopAppsReadAt = now;
        }
        for (NSRunningApplication *app in desktopApps) {
            if (!BMIncludeApp(app, excluded)) continue;
            if ([app isEqual:front]) [apps insertObject:app atIndex:0];
            else [apps addObject:app];
        }
    }
    if (!apps.count) return @[];

    NSArray *info = CFBridgingRelease(CGWindowListCopyWindowInfo(
        kCGWindowListOptionAll | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
    BMPruneKnownElements(info);
    NSDictionary *signatures = BMWindowSignatures(info);
    NSTimeInterval now = NSProcessInfo.processInfo.systemUptime;
    if (!appSnapshots) appSnapshots = [NSMutableDictionary dictionary];
    for (NSNumber *pid in appSnapshots.allKeys) {
        BMAppSnapshot *entry = appSnapshots[pid];
        if (now - entry.created >= BMSnapshotLifetime || ![entry.signature isEqual:signatures[pid]])
            [appSnapshots removeObjectForKey:pid];
    }
    // Keep the front app fresh even when it just focused a different document
    // with the same title. Cached background rows are copied before ranking.
    NSMutableArray *batches = [NSMutableArray arrayWithCapacity:apps.count];
    NSMutableArray<NSNumber *> *misses = [NSMutableArray array];
    NSMutableSet<NSNumber *> *missPIDs = [NSMutableSet set];
    pid_t frontPID = workspace.frontmostApplication.processIdentifier;
    for (NSRunningApplication *app in apps) {
        NSNumber *pid = @(app.processIdentifier);
        BMAppSnapshot *entry = appSnapshots[pid];
        if (app.processIdentifier != frontPID && [entry.app isEqual:app]) {
            NSMutableArray *copies = [NSMutableArray arrayWithCapacity:entry.windows.count];
            for (BMWindow *window in entry.windows) [copies addObject:[window snapshotCopy]];
            [batches addObject:copies];
        } else {
            [appSnapshots removeObjectForKey:pid];
            [misses addObject:@(batches.count)];
            [missPIDs addObject:pid];
            [batches addObject:@[]];
        }
    }
    NSDictionary<NSNumber *, NSArray<NSDictionary *> *> *cgCandidates =
        missPIDs.count ? BMCandidateCGWindowsByPID(info, missPIDs) : @{};
    // Bound fan-out and total scan time even with several unresponsive apps.
    NSTimeInterval deadline = now + 0.25;
    NSMutableIndexSet *completeBatches = [NSMutableIndexSet indexSet];
    __block NSUInteger next = 0;
    NSUInteger workers = MIN(misses.count, 8);
    dispatch_apply(workers, dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^(size_t worker) {
        (void)worker;
        while (NSProcessInfo.processInfo.systemUptime < deadline) {
            NSUInteger index;
            @synchronized (batches) { index = next++; }
            if (index >= misses.count) break;
            @autoreleasepool {
                index = misses[index].unsignedIntegerValue;
                BOOL complete;
                NSRunningApplication *app = apps[index];
                NSArray *batch = BMReadApp(app, deadline, cgCandidates[@(app.processIdentifier)], &complete);
                @synchronized (batches) {
                    batches[index] = batch;
                    if (complete) [completeBatches addIndex:index];
                }
            }
        }
    });
    for (NSNumber *slot in misses) {
        NSUInteger index = slot.unsignedIntegerValue;
        NSRunningApplication *app = apps[index];
        NSNumber *pid = @(app.processIdentifier);
        NSArray *batch = batches[index];
        if (app.processIdentifier == frontPID || !batch.count || !signatures[pid] ||
            ![completeBatches containsIndex:index]) continue;
        BMAppSnapshot *entry = [BMAppSnapshot new];
        entry.app = app;
        entry.signature = signatures[pid];
        entry.created = now;
        NSMutableArray *copies = [NSMutableArray arrayWithCapacity:batch.count];
        for (BMWindow *window in batch) [copies addObject:[window snapshotCopy]];
        entry.windows = copies;
        appSnapshots[pid] = entry;
    }
    NSMutableArray *windows = [NSMutableArray array];
    for (NSArray *batch in batches) [windows addObjectsFromArray:batch];
    if (!windows.count) return @[];
    return BMOrderWindows(windows, info, workspace.frontmostApplication.processIdentifier);
}

void BMQueryWindows(pid_t onlyPID, NSSet<NSString *> *excluded, void (^completion)(NSArray<BMWindow *> *)) {
    NSSet *filter = [excluded copy];
    dispatch_async(BMWindowQueue(), ^{
        @autoreleasepool {
            NSArray *windows = BMSnapshot(onlyPID, filter);
            dispatch_async(dispatch_get_main_queue(), ^{ completion(windows); });
        }
    });
}

static void BMPressButton(AXUIElementRef element, pid_t pid, CFStringRef attribute) {
    __attribute__((objc_precise_lifetime)) id button = BMAttribute(element, attribute);
    AXUIElementRef target = BMElement(button, pid, BMActionTimeout);
    if (target) AXUIElementPerformAction(target, kAXPressAction);
}

static BOOL BMApplyAction(BMWindow *window, BMWindowAction action) {
    NSRunningApplication *app = window.app;
    pid_t pid = window.pid;
    [appSnapshots removeObjectForKey:@(pid)];
    if (app.terminated || pid <= 0 || app.processIdentifier != pid) return NO;
    AXUIElementRef element = BMElement(window.element, pid, BMActionTimeout);
    CGWindowID number = kCGNullWindowID;
    if (element) {
        if (![BMAttribute(element, kAXRoleAttribute) isEqual:(__bridge id)kAXWindowRole]) {
            element = NULL;
        } else {
            number = BMWindowNumber(element);
            if (window.windowID && number && number != window.windowID) return NO;
        }
    }
    CGWindowID targetWid = number != kCGNullWindowID ? number : window.windowID;

    switch (action) {
        case BMWindowClose:
            if (!element) return NO;
            // A timed-out press can still have opened a save sheet. Never retry it.
            BMPressButton(element, pid, kAXCloseButtonAttribute);
            return YES;
        case BMWindowMinimize: {
            if (!element) return NO;
            AXError error = AXUIElementSetAttributeValue(element, kAXMinimizedAttribute, kCFBooleanTrue);
            if (error == kAXErrorAttributeUnsupported || error == kAXErrorNotImplemented)
                BMPressButton(element, pid, kAXMinimizeButtonAttribute);
            return YES;
        }
        case BMWindowActivate: {
            if (!element && targetWid == kCGNullWindowID) return NO;
            if (app.hidden) [app unhide];
            if (element) {
                id minimized = BMAttribute(element, kAXMinimizedAttribute);
                if ([minimized isEqual:@YES] || (!minimized && window.minimized)) {
                    AXError restore = AXUIElementSetAttributeValue(element, kAXMinimizedAttribute, kCFBooleanFalse);
                    if (restore != kAXErrorSuccess && ![BMAttribute(element, kAXMinimizedAttribute) isEqual:@NO]) return NO;
                }
            }

            if (!element) {
                if (!BMWindowIsOrderedInSpace(targetWid)) return NO;
                BOOL slsFocused = BMFocusWindowWithSkyLight(pid, targetWid);
                if (!slsFocused) return NO;
                BMRememberWindow(nil, targetWid);
                return YES;
            }

            // Use SkyLight to switch Spaces and transfer keyboard focus to the exact CGWindowID
            // without pulling unrelated windows of the same app forward.
            BOOL slsFocused = BMFocusWindowWithSkyLight(pid, targetWid);

            // Also synchronize AX main/focused/raise state so AppKit/Electron/Chromium apps
            // update their internal key window even when SkyLight focus is unavailable.
            AXError main = AXUIElementSetAttributeValue(element, kAXMainAttribute, kCFBooleanTrue);
            if (!slsFocused) {
                if (main == kAXErrorInvalidUIElement || main == kAXErrorCannotComplete) return NO;
                if (main != kAXErrorSuccess && AXUIElementPerformAction(element, kAXRaiseAction) != kAXErrorSuccess)
                    return NO;
            }
            AXUIElementRef root = BMCreateAppElement(pid, BMActionTimeout);
            if (root) {
                if (!slsFocused && !app.active &&
                    AXUIElementSetAttributeValue(root, kAXFrontmostAttribute, kCFBooleanTrue) != kAXErrorSuccess) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
                    [app activateWithOptions:NSApplicationActivateIgnoringOtherApps];
#pragma clang diagnostic pop
                }
                AXUIElementSetAttributeValue(root, kAXFocusedWindowAttribute, element);
                AXUIElementPerformAction(element, kAXRaiseAction);
                CFRelease(root);
            } else {
                AXUIElementPerformAction(element, kAXRaiseAction);
            }
            BMRememberWindow(window.element, targetWid);
            return YES;
        }
    }
    return NO;
}

void BMPerformWindowAction(BMWindow *window, BMWindowAction action, void (^completion)(void)) {
    dispatch_async(BMWindowQueue(), ^{
        @autoreleasepool {
            BMApplyAction(window, action);
            dispatch_async(dispatch_get_main_queue(), completion);
        }
    });
}

typedef NS_ENUM(NSInteger, BMCycleDecision) {
    BMCycleDecisionActivate,
    BMCycleDecisionKeepFocus,
};

@interface BMWindowRef : NSObject
@property(nonatomic) CGWindowID windowID;
@property(nonatomic, strong) id element;
@end
@implementation BMWindowRef
@end

@interface BMAppCycleState : NSObject
@property(nonatomic) pid_t pid;
@property(nonatomic, strong) NSMutableArray<BMWindowRef *> *order;
@property(nonatomic, strong) NSMutableArray<BMWindowRef *> *visited;
@property(nonatomic, strong) BMWindowRef *lastActivated;
@property(nonatomic) NSTimeInterval updatedAt;
- (BMAppCycleState *)copyState;
@end
@implementation BMAppCycleState
- (BMAppCycleState *)copyState {
    BMAppCycleState *copy = [BMAppCycleState new];
    copy.pid = self.pid;
    copy.order = [self.order mutableCopy];
    copy.visited = [self.visited mutableCopy];
    copy.lastActivated = self.lastActivated;
    copy.updatedAt = self.updatedAt;
    return copy;
}
@end

static const NSTimeInterval BMCycleRapidGrace = 1.0;
static const NSTimeInterval BMCycleComboWindow = 3.0;
static BMAppCycleState *launcherCycle;

static BMWindowRef *BMRefForWindow(BMWindow *window) {
    BMWindowRef *ref = [BMWindowRef new];
    ref.windowID = window.windowID;
    ref.element = window.element;
    return ref;
}

static BOOL BMWindowMatchesRef(BMWindow *window, BMWindowRef *ref) {
    if (!window || !ref) return NO;
    if (window.windowID != kCGNullWindowID && ref.windowID != kCGNullWindowID)
        return window.windowID == ref.windowID;
    return window.element && ref.element && [window.element isEqual:ref.element];
}

static BOOL BMWindowInRefs(BMWindow *window, NSArray<BMWindowRef *> *refs) {
    for (BMWindowRef *ref in refs) {
        if (BMWindowMatchesRef(window, ref)) return YES;
    }
    return NO;
}

static BMWindow *BMFindWindowMatchingRef(NSArray<BMWindow *> *windows, BMWindowRef *ref) {
    for (BMWindow *window in windows) {
        if (BMWindowMatchesRef(window, ref)) return window;
    }
    return nil;
}

static BMCycleDecision BMNextCycleStep(pid_t pid,
                                       BOOL isActive,
                                       NSArray<BMWindow *> *windows,
                                       NSTimeInterval now,
                                       BMAppCycleState * __strong *statePtr,
                                       BMWindow * __autoreleasing *targetOut) {
    if (targetOut) *targetOut = nil;
    BMAppCycleState *state = (statePtr && *statePtr) ? [*statePtr copyState] : nil;

    if (!isActive) {
        BMWindow *target = windows.firstObject;
        BMAppCycleState *fresh = [BMAppCycleState new];
        fresh.pid = pid;
        fresh.order = [NSMutableArray arrayWithCapacity:windows.count];
        for (BMWindow *w in windows) [fresh.order addObject:BMRefForWindow(w)];
        BMWindowRef *targetRef = BMRefForWindow(target);
        fresh.visited = [NSMutableArray arrayWithObject:targetRef];
        fresh.lastActivated = targetRef;
        fresh.updatedAt = now;
        if (statePtr) *statePtr = fresh;
        if (targetOut) *targetOut = target;
        return BMCycleDecisionActivate;
    }

    BMWindow *focused = nil;
    for (BMWindow *w in windows) {
        if (w.focused) {
            focused = w;
            break;
        }
    }

    BOOL continuing = NO;
    if (state && state.pid == pid) {
        NSTimeInterval elapsed = now - state.updatedAt;
        if (elapsed >= 0 && elapsed <= BMCycleComboWindow) {
            BOOL recent = elapsed < BMCycleRapidGrace;
            if (focused) {
                continuing = BMWindowMatchesRef(focused, state.lastActivated) ||
                             (recent && BMWindowInRefs(focused, state.visited));
            } else if (state.lastActivated && recent) {
                continuing = YES;
            }
        }
    }

    if (!continuing) {
        state = [BMAppCycleState new];
        state.pid = pid;
        state.order = [NSMutableArray arrayWithCapacity:windows.count];
        for (BMWindow *w in windows) [state.order addObject:BMRefForWindow(w)];
        state.visited = [NSMutableArray array];
        if (focused) [state.visited addObject:BMRefForWindow(focused)];
    } else {
        if (focused && !BMWindowInRefs(focused, state.visited))
            [state.visited addObject:BMRefForWindow(focused)];
        for (BMWindow *w in windows) {
            if (!BMWindowInRefs(w, state.order))
                [state.order addObject:BMRefForWindow(w)];
        }
    }

    BMWindow *nextWindow = nil;
    for (BMWindowRef *ref in state.order) {
        BMWindow *candidate = BMFindWindowMatchingRef(windows, ref);
        if (candidate && !BMWindowInRefs(candidate, state.visited)) {
            nextWindow = candidate;
            break;
        }
    }

    if (nextWindow) {
        BMWindowRef *nextRef = BMRefForWindow(nextWindow);
        [state.visited addObject:nextRef];
        state.lastActivated = nextRef;
        state.updatedAt = now;
        if (statePtr) *statePtr = state;
        if (targetOut) *targetOut = nextWindow;
        return BMCycleDecisionActivate;
    }

    if (windows.count <= 1) {
        if (statePtr) *statePtr = nil;
        return BMCycleDecisionKeepFocus;
    }

    BMWindow *restart = nil;
    BMWindowRef *focusedRef = focused ? BMRefForWindow(focused) : nil;
    for (BMWindowRef *ref in state.order) {
        BMWindow *candidate = BMFindWindowMatchingRef(windows, ref);
        if (candidate && (!focusedRef || !BMWindowMatchesRef(candidate, focusedRef))) {
            restart = candidate;
            break;
        }
    }
    if (!restart) restart = windows.firstObject;
    BMWindowRef *restartRef = BMRefForWindow(restart);
    state.visited = [NSMutableArray arrayWithObject:restartRef];
    state.lastActivated = restartRef;
    state.updatedAt = now;
    if (statePtr) *statePtr = state;
    if (targetOut) *targetOut = restart;
    return BMCycleDecisionActivate;
}

static NSArray<BMWindow *> *BMAppWindows(NSRunningApplication *app, BOOL *completeOut) {
    if (completeOut) *completeOut = NO;
    if (!app || app.terminated || app.processIdentifier <= 0) return @[];
    NSNumber *pidKey = @(app.processIdentifier);
    [appSnapshots removeObjectForKey:pidKey];
    NSArray *info = CFBridgingRelease(CGWindowListCopyWindowInfo(
        kCGWindowListOptionAll | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
    BMPruneKnownElements(info);
    NSDictionary<NSNumber *, NSArray<NSDictionary *> *> *cgCandidates =
        BMCandidateCGWindowsByPID(info, [NSSet setWithObject:pidKey]);
    NSTimeInterval deadline = NSProcessInfo.processInfo.systemUptime + 0.25;
    BOOL complete = NO;
    NSArray<BMWindow *> *raw = BMReadApp(app, deadline, cgCandidates[pidKey], &complete);
    if (completeOut) *completeOut = complete;
    if (!raw.count) return @[];
    return BMOrderWindows(raw, info, NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier);
}

static void BMActivateAppAllWindows(NSRunningApplication *app) {
    if (!app || app.terminated) return;
    AXUIElementRef root = BMCreateAppElement(app.processIdentifier, BMActionTimeout);
    if (root) {
        AXUIElementSetAttributeValue(root, kAXFrontmostAttribute, kCFBooleanTrue);
        CFRelease(root);
    }
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    [app activateWithOptions:(NSApplicationActivateAllWindows | NSApplicationActivateIgnoringOtherApps)];
#pragma clang diagnostic pop
}

static void BMEnsureCycleActivationObserver(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        [NSWorkspace.sharedWorkspace.notificationCenter
            addObserverForName:NSWorkspaceDidActivateApplicationNotification
                        object:nil
                         queue:nil
                    usingBlock:^(NSNotification *note) {
                        NSRunningApplication *app = note.userInfo[NSWorkspaceApplicationKey];
                        pid_t activatedPID = app.processIdentifier;
                        dispatch_async(BMWindowQueue(), ^{
                            if (launcherCycle && activatedPID != launcherCycle.pid)
                                launcherCycle = nil;
                        });
                    }];
    });
}

BMAppToggleResult BMToggleAppWindows(pid_t pid) {
    if (pid <= 0) return BMAppToggleNotRunning;
    BMEnsureCycleActivationObserver();
    __block BMAppToggleResult result = BMAppToggleNotRunning;
    dispatch_sync(BMWindowQueue(), ^{
        @autoreleasepool {
            NSRunningApplication *app = [NSRunningApplication runningApplicationWithProcessIdentifier:pid];
            if (!app || app.terminated || app.activationPolicy != NSApplicationActivationPolicyRegular) {
                if (launcherCycle.pid == pid) launcherCycle = nil;
                result = BMAppToggleNotRunning;
                return;
            }
            NSTimeInterval now = NSProcessInfo.processInfo.systemUptime;
            if (app.hidden) {
                launcherCycle = nil;
                [app unhide];
                // Wait briefly for WindowServer to unhide and reattach windows to their Spaces.
                for (int i = 0; i < 8 && app.hidden; ++i) {
                    usleep(20000);
                }
                BOOL complete = NO;
                NSArray<BMWindow *> *windows = BMAppWindows(app, &complete);
                for (int i = 0; i < 4 && !windows.count; ++i) {
                    usleep(25000);
                    windows = BMAppWindows(app, &complete);
                }
                if (windows.count > 0) {
                    BMWindow *first = windows.firstObject;
                    BOOL anyVisible = NO;
                    for (BMWindow *w in windows) {
                        if (!w.minimized) {
                            anyVisible = YES;
                            break;
                        }
                    }
                    if (anyVisible) BMActivateAppAllWindows(app);
                    if (BMApplyAction(first, BMWindowActivate) || anyVisible) {
                        BMAppCycleState *fresh = [BMAppCycleState new];
                        fresh.pid = pid;
                        fresh.order = [NSMutableArray arrayWithCapacity:windows.count];
                        for (BMWindow *w in windows) [fresh.order addObject:BMRefForWindow(w)];
                        BMWindowRef *firstRef = BMRefForWindow(first);
                        fresh.visited = [NSMutableArray arrayWithObject:firstRef];
                        fresh.lastActivated = firstRef;
                        fresh.updatedAt = NSProcessInfo.processInfo.systemUptime;
                        launcherCycle = fresh;
                        result = BMAppToggleRestored;
                        return;
                    }
                }
                if (complete) {
                    result = BMAppToggleBackground;
                } else {
                    BMActivateAppAllWindows(app);
                    result = app.active ? BMAppToggleRestored : BMAppToggleBackground;
                }
                return;
            }

            BOOL isActive = app.active;
            BOOL effectiveActive = isActive ||
                (launcherCycle && launcherCycle.pid == pid && (now - launcherCycle.updatedAt) < BMCycleRapidGrace);
            BOOL complete = NO;
            NSArray<BMWindow *> *windows = BMAppWindows(app, &complete);
            if (!windows.count) {
                launcherCycle = nil;
                if (isActive && !complete) {
                    BMActivateAppAllWindows(app);
                    result = BMAppToggleKept;
                } else {
                    result = BMAppToggleBackground;
                }
                return;
            }

            NSMutableArray<BMWindow *> *candidates = [windows mutableCopy];
            while (candidates.count > 0) {
                BMAppCycleState *nextState = launcherCycle;
                BMWindow *target = nil;
                BMCycleDecision decision = BMNextCycleStep(
                    pid, effectiveActive, candidates, now, &nextState, &target);
                switch (decision) {
                    case BMCycleDecisionKeepFocus:
                        launcherCycle = nil;
                        BMActivateAppAllWindows(app);
                        result = BMAppToggleKept;
                        return;
                    case BMCycleDecisionActivate:
                        if (target && BMApplyAction(target, BMWindowActivate)) {
                            launcherCycle = nextState;
                            result = BMAppToggleSwitched;
                            return;
                        }
                        if (target) [candidates removeObject:target];
                        else break;
                        break;
                }
            }

            launcherCycle = nil;
            result = BMAppToggleBackground;
        }
    });
    return result;
}
