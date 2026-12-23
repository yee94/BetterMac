#import "BMPreview.h"

// HIServices exports this mapping, but it isn't part of the public AX API.
// Without it, keep the AX window usable and leave capture disabled for it.
extern AXError _AXUIElementGetWindow(AXUIElementRef, CGWindowID *) __attribute__((weak_import));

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
static NSSet<NSString *> *trackedExclusions;
static id activationObserver;
static NSRunningApplication *observedApp;
static id focusObserver;

static void BMRemember(id element) {
    if (!BMIsElement(element)) return;
    if (!recentElements) recentElements = [NSMutableArray array];
    [recentElements removeObject:element];
    [recentElements insertObject:element atIndex:0];
    if (recentElements.count > 64) [recentElements removeLastObject];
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
        }
    });
}

static CGWindowID BMWindowNumber(AXUIElementRef element) {
    CGWindowID number = kCGNullWindowID;
    if (!_AXUIElementGetWindow || _AXUIElementGetWindow(element, &number) != kAXErrorSuccess)
        return kCGNullWindowID;
    return number;
}

static NSArray<BMWindow *> *BMReadApp(NSRunningApplication *app, NSTimeInterval deadline, BOOL *complete) {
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
    if (!attrs) return @[];

    // Query the key window first, even if a partial AXWindows response omits it.
    NSMutableOrderedSet *elements = [NSMutableOrderedSet orderedSet];
    if (BMIsElement(attrs[1])) [elements addObject:attrs[1]];
    if (BMIsElement(attrs[2])) [elements addObject:attrs[2]];
    if ([attrs[0] isKindOfClass:NSArray.class]) [elements addObjectsFromArray:attrs[0]];
    NSMutableArray<BMWindow *> *windows = [NSMutableArray array];
    NSArray *names = @[(__bridge id)kAXRoleAttribute, (__bridge id)kAXSubroleAttribute,
                       (__bridge id)kAXTitleAttribute, (__bridge id)kAXMinimizedAttribute,
                       (__bridge id)kAXCloseButtonAttribute];
    for (id value in elements) {
        remaining = deadline - NSProcessInfo.processInfo.systemUptime;
        if (remaining <= 0) return windows;
        AXUIElementRef element = BMElement(value, pid, MIN(BMReadTimeout, remaining));
        if (!element) continue;
        NSArray *fields = BMAttributes(element, names, &error);
        if (error == kAXErrorCannotComplete) return windows;
        if (![fields[0] isEqual:(__bridge id)kAXWindowRole]) continue;
        id subrole = fields[1];
        BOOL standard = [subrole isEqual:(__bridge id)kAXStandardWindowSubrole];
        BOOL dialog = [subrole isEqual:(__bridge id)kAXDialogSubrole] ||
                      [subrole isEqual:(__bridge id)kAXSystemDialogSubrole];
        BOOL unspecified = ![subrole isKindOfClass:NSString.class] || [subrole isEqual:(__bridge id)kAXUnknownSubrole];
        if (!standard && !dialog && !(unspecified && BMIsElement(fields[4]))) continue;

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
        window.focused = [value isEqual:attrs[1]];
        window.mainWindow = [value isEqual:attrs[2]];
        [windows addObject:window];
    }
    *complete = YES;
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
        window.recentOrder = recentElements ? [recentElements indexOfObject:window.element] : NSNotFound;
        [result addObject:window];
    }
    // An excluded panel or a sheet may be key. Prefer its app's main document
    // and use the top visible window only if AX supplies neither candidate.
    if (!focused) focused = main ? main : front;
    focused.focused = YES;
    if (focused) BMRemember(focused.element);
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
            [batches addObject:@[]];
        }
    }
    // Bound fan-out and total scan time even with several unresponsive apps.
    NSTimeInterval deadline = now + 0.18;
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
                NSArray *batch = BMReadApp(apps[index], deadline, &complete);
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

static void BMApplyAction(BMWindow *window, BMWindowAction action) {
    NSRunningApplication *app = window.app;
    pid_t pid = window.pid;
    [appSnapshots removeObjectForKey:@(pid)];
    if (app.terminated || pid <= 0 || app.processIdentifier != pid) return;
    AXUIElementRef element = BMElement(window.element, pid, BMActionTimeout);
    if (!element || ![BMAttribute(element, kAXRoleAttribute) isEqual:(__bridge id)kAXWindowRole]) return;
    CGWindowID number = BMWindowNumber(element);
    if (window.windowID && number && number != window.windowID) return;

    switch (action) {
        case BMWindowClose:
            // A timed-out press can still have opened a save sheet. Never retry it.
            BMPressButton(element, pid, kAXCloseButtonAttribute);
            break;
        case BMWindowMinimize: {
            AXError error = AXUIElementSetAttributeValue(element, kAXMinimizedAttribute, kCFBooleanTrue);
            if (error == kAXErrorAttributeUnsupported || error == kAXErrorNotImplemented)
                BMPressButton(element, pid, kAXMinimizeButtonAttribute);
            break;
        }
        case BMWindowActivate: {
            if (app.hidden) [app unhide];
            id minimized = BMAttribute(element, kAXMinimizedAttribute);
            if ([minimized isEqual:@YES] || (!minimized && window.minimized)) {
                AXError restore = AXUIElementSetAttributeValue(element, kAXMinimizedAttribute, kCFBooleanFalse);
                if (restore != kAXErrorSuccess && ![BMAttribute(element, kAXMinimizedAttribute) isEqual:@NO]) return;
            }

            // Choose the document before activating its app, then raise that same
            // AX window after activation. Never request activation of all windows.
            AXError main = AXUIElementSetAttributeValue(element, kAXMainAttribute, kCFBooleanTrue);
            if (main == kAXErrorInvalidUIElement || main == kAXErrorCannotComplete) return;
            if (main != kAXErrorSuccess && AXUIElementPerformAction(element, kAXRaiseAction) != kAXErrorSuccess) return;
            AXUIElementRef root = BMCreateAppElement(pid, BMActionTimeout);
            if (!root) return;
            if (!app.active && AXUIElementSetAttributeValue(root, kAXFrontmostAttribute, kCFBooleanTrue) != kAXErrorSuccess)
                [app activateWithOptions:0];
            AXUIElementSetAttributeValue(root, kAXFocusedWindowAttribute, element);
            AXUIElementPerformAction(element, kAXRaiseAction);
            if ([BMAttribute(root, kAXFocusedWindowAttribute) isEqual:window.element]) BMRemember(window.element);
            CFRelease(root);
            break;
        }
    }
}

void BMPerformWindowAction(BMWindow *window, BMWindowAction action, void (^completion)(void)) {
    dispatch_async(BMWindowQueue(), ^{
        @autoreleasepool {
            BMApplyAction(window, action);
            dispatch_async(dispatch_get_main_queue(), completion);
        }
    });
}
