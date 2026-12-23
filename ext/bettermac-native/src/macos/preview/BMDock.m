#import "BMPreview.h"

static id attribute(AXUIElementRef item, CFStringRef key) {
    CFTypeRef value = NULL;
    AXUIElementCopyAttributeValue(item, key, &value);
    return CFBridgingRelease(value);
}

static pid_t appForItem(AXUIElementRef item, CGFloat desktopTop, NSRect *icon) {
    if (![attribute(item, kAXSubroleAttribute) isEqual:(__bridge NSString *)kAXApplicationDockItemSubrole]) return 0;
    id position = attribute(item, kAXPositionAttribute);
    id size = attribute(item, kAXSizeAttribute);
    CGPoint point;
    CGSize extent;
    if (!position || !size || CFGetTypeID((__bridge CFTypeRef)position) != AXValueGetTypeID() ||
        CFGetTypeID((__bridge CFTypeRef)size) != AXValueGetTypeID() ||
        !AXValueGetValue((__bridge AXValueRef)position, kAXValueCGPointType, &point) ||
        !AXValueGetValue((__bridge AXValueRef)size, kAXValueCGSizeType, &extent)) return 0;
    *icon = NSMakeRect(point.x, desktopTop - point.y - extent.height, extent.width, extent.height);
    id url = attribute(item, kAXURLAttribute);
    NSString *path = [url isKindOfClass:NSURL.class] ? [url path] : nil;
    NSString *title = attribute(item, kAXTitleAttribute);
    pid_t fallback = 0;
    NSUInteger matches = 0;
    for (NSRunningApplication *app in NSWorkspace.sharedWorkspace.runningApplications) {
        if (app.activationPolicy != NSApplicationActivationPolicyRegular || app.terminated) continue;
        if (path && [app.bundleURL.path isEqual:path]) return app.processIdentifier;
        if ([app.localizedName isEqual:title]) {
            fallback = app.processIdentifier;
            ++matches;
        }
    }
    return matches == 1 ? fallback : 0;
}

// Resolve the actual icon after magnification. Restrict hit tests to Dock's AX tree.
static pid_t dockHit(NSPoint point, CGFloat desktopTop, NSRect *icon) {
    pid_t dockPID = [NSRunningApplication runningApplicationsWithBundleIdentifier:@"com.apple.dock"].firstObject.processIdentifier;
    if (dockPID <= 0) return 0;
    AXUIElementRef dock = AXUIElementCreateApplication(dockPID);
    if (!dock) return 0;
    AXUIElementSetMessagingTimeout(dock, 0.08);
    AXUIElementRef item = NULL;
    AXUIElementCopyElementAtPosition(dock, point.x, desktopTop - point.y, &item);
    CFRelease(dock);
    if (!item) return 0;
    AXUIElementSetMessagingTimeout(item, 0.08);
    pid_t pid = appForItem(item, desktopTop, icon);
    CFRelease(item);
    return pid;
}

@implementation BMDock {
    NSUInteger _generation;
    pid_t _pid;
    NSRect _icon;
    NSTimer *_hover;
    NSTimer *_leave;
}

- (void)cancel {
    ++_generation;
    [_hover invalidate];
    [_leave invalidate];
    _hover = _leave = nil;
    _pid = 0;
    _icon = NSZeroRect;
}

- (BOOL)overPreview:(NSPoint)point {
    if (!_pid) return NO;
    if (NSPointInRect(point, _icon)) return YES;
    if (!self.panel.visible) return NO;
    // Allow diagonal travel from the icon to any thumbnail, including over the gap.
    NSRect frame = self.panel.frame;
    if (NSPointInRect(point, NSInsetRect(frame, -4, -4))) return YES;
    if (NSMaxY(_icon) <= NSMinY(frame)) {
        return point.y >= NSMaxY(_icon) && point.y <= NSMinY(frame) &&
               point.x >= NSMinX(frame) && point.x <= NSMaxX(frame);
    }
    if (point.y < NSMinY(frame) || point.y > NSMaxY(frame)) return NO;
    return (point.x >= NSMaxX(_icon) && point.x <= NSMinX(frame)) ||
           (point.x >= NSMaxX(frame) && point.x <= NSMinX(_icon));
}

- (void)probe:(NSUInteger)generation retry:(BOOL)retry {
    NSPoint point = NSEvent.mouseLocation;
    CGFloat top = NSMaxY(NSScreen.screens.firstObject.frame);
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSRect icon = NSZeroRect;
        pid_t pid = dockHit(point, top, &icon);
        dispatch_async(dispatch_get_main_queue(), ^{
            if (generation != self->_generation || NSEvent.pressedMouseButtons) return;
            if (!pid || !NSPointInRect(NSEvent.mouseLocation, icon)) {
                // An auto-hidden Dock can still be sliding in on the first hit test.
                if (retry && !self->_pid) {
                    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 220 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
                        if (generation == self->_generation) [self probe:generation retry:NO];
                    });
                }
                return;
            }
            [self->_leave invalidate];
            self->_leave = nil;
            self->_icon = icon;
            if (self->_pid == pid) return;
            self->_pid = pid;
            self.onChange(pid, icon);
        });
    });
}

- (void)pointerMoved {
    ++_generation;
    NSPoint point = NSEvent.mouseLocation;
    if ([self overPreview:point]) {
        [_hover invalidate];
        _hover = nil;
        [_leave invalidate];
        _leave = nil;
        return;
    }
    if (_pid && !_leave) {
        _leave = [NSTimer scheduledTimerWithTimeInterval:0.22 repeats:NO block:^(NSTimer * __unused timer) {
            self->_leave = nil;
            if ([self overPreview:NSEvent.mouseLocation]) return;
            self->_pid = 0;
            self->_icon = NSZeroRect;
            self.onChange(0, NSZeroRect);
        }];
    }
    for (NSScreen *screen in NSScreen.screens) {
        NSRect frame = screen.frame;
        if (!NSPointInRect(point, frame)) continue;
        CGFloat edge = MIN(point.y - NSMinY(frame), MIN(point.x - NSMinX(frame), NSMaxX(frame) - point.x));
        if (edge > 160) break;
        NSTimeInterval dwell = _pid ? 0.075 : 0.18;
        if (_hover.valid) {
            _hover.fireDate = [NSDate dateWithTimeIntervalSinceNow:dwell];
        } else {
            _hover = [NSTimer scheduledTimerWithTimeInterval:dwell repeats:NO block:^(NSTimer * __unused timer) {
                self->_hover = nil;
                [self probe:self->_generation retry:YES];
            }];
        }
        return;
    }
    [_hover invalidate];
    _hover = nil;
}
@end
