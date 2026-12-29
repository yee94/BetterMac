#import "../src/macos/preview/BMPreview.h"
#import <QuartzCore/CALayer.h>
#include <assert.h>

@implementation BMWindow
@end

// Exercise the actual AppKit hierarchy without ordering a window over the desktop.
@interface TestPreviewPanel : BMPreviewPanel
@end
static __weak TestPreviewPanel *shown;
static int hides;
@implementation TestPreviewPanel
- (void)orderOut:(id)sender {
    if (self.visible) ++hides;
    [super orderOut:sender];
}
- (void)orderFrontRegardless {
    self.level = NSNormalWindowLevel;
    [self orderWindow:NSWindowBelow relativeTo:0];
    shown = self;
}
@end

// Run the real release/click arbitration with a background panel and fake AX targets.
#define BMPreviewPanel TestPreviewPanel
#import "../src/macos/preview/BMPreview.m"
#undef BMPreviewPanel

static NSArray<BMWindow *> *items;
static BMWindow *performed;
static BMWindowAction performedAction;
void BMConfigureWindowTracking(bool enabled, NSSet<NSString *> *excluded) {}
void BMQueryWindows(pid_t pid, NSSet<NSString *> *excluded, void (^completion)(NSArray<BMWindow *> *)) {
    completion(items);
}
void BMPerformWindowAction(BMWindow *item, BMWindowAction action, void (^completion)(void)) {
    assert(!performed);
    performed = item;
    performedAction = action;
    completion();
}

static NSButton *button(NSView *view, NSString *label) {
    if ([view isKindOfClass:NSButton.class] && [view.accessibilityLabel isEqual:label]) return (NSButton *)view;
    for (NSView *child in view.subviews) {
        NSButton *found = button(child, label);
        if (found) return found;
    }
    return nil;
}

static NSTextField *textField(NSView *view, NSString *text) {
    if ([view isKindOfClass:NSTextField.class] && [[(NSTextField *)view stringValue] isEqual:text])
        return (NSTextField *)view;
    for (NSView *child in view.subviews) {
        NSTextField *found = textField(child, text);
        if (found) return found;
    }
    return nil;
}

static BOOL showsImage(NSView *view, NSImage *image) {
    if ([view isKindOfClass:NSImageView.class] && [(NSImageView *)view image] == image) return YES;
    for (NSView *child in view.subviews) if (showsImage(child, image)) return YES;
    return NO;
}

static BOOL framed(NSButton *button) {
    NSView *tile = button.superview;
    for (NSView *view in tile.subviews) {
        if (!view.hidden && NSEqualRects(view.frame, tile.bounds) && view.layer.borderWidth >= 2 &&
            view.layer.cornerRadius > 0 && view.layer.borderColor) return YES;
    }
    return NO;
}

static NSUInteger glassCount(NSView *view, Class material) {
    NSUInteger count = [view isKindOfClass:material] ? 1 : 0;
    for (NSView *child in view.subviews) count += glassCount(child, material);
    return count;
}

static NSEvent *mouse(NSButton *target, NSEventType type) {
    static NSInteger eventNumber = 1;
    if (type == NSEventTypeLeftMouseDown) ++eventNumber;
    NSPoint center = NSMakePoint(NSMidX(target.bounds), NSMidY(target.bounds));
    return [NSEvent mouseEventWithType:type location:[target convertPoint:center toView:nil]
        modifierFlags:NSEventModifierFlagCommand timestamp:NSProcessInfo.processInfo.systemUptime
        windowNumber:target.window.windowNumber context:nil eventNumber:eventNumber clickCount:1 pressure:1];
}

int main(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        NSScreen *screen = NSScreen.mainScreen;
        assert(screen);
        updateDisplays();
        CGFloat desktopTop = NSMaxY(NSScreen.screens.firstObject.frame);
        for (NSScreen *display in NSScreen.screens) {
            NSRect frame = display.frame;
            CGFloat x = NSMidX(frame), y = desktopTop - NSMidY(frame);
            if (NSWidth(frame) > 320 && NSHeight(frame) > 320 && NSScreen.screens.count <= BMMaxDisplays)
                assert(!nearDock(x, y));
            assert(nearDock(NSMinX(frame) + 1, y) && nearDock(NSMaxX(frame) - 1, y));
            assert(nearDock(x, desktopTop - NSMinY(frame) - 1));
        }
        TestPreviewPanel *panel = [TestPreviewPanel new];
        BMWindow *a = [BMWindow new], *b = [BMWindow new];
        a.title = @"A";
        b.title = @"B";
        __block NSInteger selected = 0;
        __block BMWindow *clicked = nil;
        __block BMWindowAction action = BMWindowActivate;
        panel.onHover = ^(NSInteger index) { selected = index; };
        panel.onAction = ^(BMWindow *item, BMWindowAction verb) { clicked = item; action = verb; };
        [panel presentWindows:@[a,b] selected:0 screen:screen dockIcon:NSZeroRect thumbnails:YES];
        NSButton *first = button(panel.contentView, @"A");
        NSButton *second = button(panel.contentView, @"B");
        assert(first && second && first.accessibilitySelected && !second.accessibilitySelected);
        assert(framed(first) && !framed(second));
        [panel setThumbnail:[[NSImage alloc] initWithSize:NSMakeSize(80, 140)] forWindow:a];
        assert(framed(first));
        [panel sendEvent:mouse(second, NSEventTypeMouseMoved)];
        assert(second.accessibilitySelected && !first.accessibilitySelected && "Cmd-Tab must follow the pointer to B");
        assert(selected == 1);
        assert(!framed(first) && framed(second));
        NSButton *close = button(second.superview, @"关闭窗口");
        NSButton *minimize = button(second.superview, @"最小化");
        assert(close && minimize && !close.hidden && !minimize.hidden);
        Class material = NSVisualEffectView.class;
#if defined(__MAC_26_0) && __MAC_OS_X_VERSION_MAX_ALLOWED >= __MAC_26_0
        if (@available(macOS 26.0, *)) material = NSGlassEffectView.class;
#endif
        assert([panel.contentView isKindOfClass:material] && glassCount(panel.contentView, material) == 1);
        assert(NSWidth(close.frame) == 24 && NSHeight(minimize.frame) == 24);
        [panel selectIndex:0];
        assert(first.accessibilitySelected && close.hidden && minimize.hidden);
        assert(framed(first) && !framed(second));
        [panel sendEvent:mouse(second, NSEventTypeMouseMoved)];
        assert(second.accessibilitySelected);
        NSSize keyboard = panel.frame.size;
        for (NSString *label in @[@"关闭窗口", @"最小化", @"B"]) {
            [panel orderOut:nil];
            [panel presentWindows:@[a,b] selected:0 screen:screen dockIcon:NSZeroRect thumbnails:YES];
            second = button(panel.contentView, @"B");
            [panel sendEvent:mouse(second, NSEventTypeMouseMoved)];
            NSButton *target = button(second.superview, label);
            clicked = nil;
            [panel sendEvent:mouse(target, NSEventTypeMouseMoved)];
            NSEvent *down = mouse(target, NSEventTypeLeftMouseDown);
            assert([panel.contentView hitTest:down.locationInWindow] == target);
            [NSApp postEvent:mouse(target, NSEventTypeLeftMouseUp) atStart:YES];
            [panel sendEvent:down];
            if (!clicked) fprintf(stderr, "Click missed: %s\n", label.UTF8String);
            assert(clicked == b && action == target.tag);
        }
        NSRect icon = NSMakeRect(NSMidX(screen.frame), NSMinY(screen.frame), 48, 48);
        [panel presentWindows:@[a,b] selected:-1 screen:screen dockIcon:icon thumbnails:YES];
        NSSize dock = panel.frame.size;
        printf("Two windows: keyboard %.0fx%.0f, Dock %.0fx%.0f\n", keyboard.width, keyboard.height, dock.width, dock.height);
        fflush(stdout);
        assert(keyboard.width <= 468 && keyboard.height <= 175);
        assert(dock.width <= 380 && dock.height <= 145);
        assert(!panel.canBecomeKeyWindow);
        second = button(panel.contentView, @"B");
        [panel sendEvent:mouse(second, NSEventTypeMouseMoved)];
        assert(!second.accessibilitySelected && !button(second.superview, @"关闭窗口").hidden);
        assert(!framed(second));
        [panel orderOut:nil];

        // Rebinding the same controls to a new order must not carry old click
        // targets, focus, hover controls or thumbnails into the new session.
        NSImage *sample = [[NSImage alloc] initWithSize:NSMakeSize(140, 80)];
        a.initialThumbnail = sample;
        [panel presentWindows:@[b,a] selected:-1 screen:screen dockIcon:icon thumbnails:YES];
        assert(button(panel.contentView, @"A") == second && !second.accessibilitySelected);
        assert(showsImage(second.superview, sample) && button(second.superview, @"关闭窗口").hidden);
        [panel sendEvent:mouse(second, NSEventTypeMouseMoved)];
        [button(second.superview, @"关闭窗口") performClick:nil];
        assert(clicked == a && action == BMWindowClose);
        [panel orderOut:nil];
        assert(!panel.visibleWindows.count && !showsImage(panel.contentView, sample));
        assert(!button(panel.contentView, @"A") && !button(panel.contentView, @"B"));
        a.initialThumbnail = nil;
        a.minimized = YES;
        [panel presentWindows:@[b,a] selected:-1 screen:screen dockIcon:icon thumbnails:YES];
        first = button(panel.contentView, @"A");
        [panel sendEvent:mouse(first, NSEventTypeMouseMoved)];
        assert(!button(first.superview, @"最小化") && !button(first.superview, @"关闭窗口").hidden);
        a.minimized = NO;
        [panel orderOut:nil];

        // Scrolling should refill the viewport once, without a burst of
        // thumbnail requests during initial layout or teardown.
        NSMutableArray *many = [NSMutableArray array];
        for (int i = 0; i < 20; ++i) {
            BMWindow *window = [BMWindow new];
            window.title = @(i).stringValue;
            [many addObject:window];
        }
        __block int changed = 0;
        panel.onViewportChanged = ^{ ++changed; };
        [panel presentWindows:many selected:-1 screen:screen dockIcon:icon thumbnails:YES];
        assert(changed == 0 && panel.visibleWindows.firstObject == many.firstObject);
        assert(panel.visibleWindows.count < many.count);
        [panel selectIndex:19];
        assert(changed > 0 && panel.visibleWindows.lastObject == many.lastObject);
        int beforeHide = changed;
        [panel orderOut:nil];
        assert(changed == beforeHide && !panel.visibleWindows.count);

        [panel presentWindows:@[a,b] selected:0 screen:screen dockIcon:NSZeroRect thumbnails:NO];
        second = button(panel.contentView, @"B");
        [panel sendEvent:mouse(second, NSEventTypeMouseMoved)];
        assert(second.accessibilitySelected && !button(second.superview, @"最小化").hidden);
        assert(framed(second) && !framed(button(panel.contentView, @"A")));
        assert(glassCount(panel.contentView, material) == 1);
        [panel orderOut:nil];

        items = @[a,b];
        a.focused = YES;
        BMPreviewController *session = [BMPreviewController new];
        session.keyboardEnabled = YES;
        session.excluded = [NSSet set];
        [session key:48 reverse:NO];
        [session present:NSZeroRect];
        if (NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier > 0) {
            int before = hides;
            [session key:50 reverse:NO];
            [session key:48 reverse:NO];
            assert(shown.visible && before == hides);
        }
        first = button(shown.contentView, @"A");
        [shown sendEvent:mouse(first, NSEventTypeMouseMoved)];
        [session finish];
        assert(performed == a && performedAction == BMWindowActivate);

        // Command-up arrives after button-down but before AppKit fires the action.
        // It must not switch to the selected window behind the close button.
        performed = nil;
        [session key:48 reverse:NO];
        [session present:NSZeroRect];
        first = button(shown.contentView, @"A");
        [shown sendEvent:mouse(first, NSEventTypeMouseMoved)];
        close = button(first.superview, @"关闭窗口");
        NSEvent *down = mouse(close, NSEventTypeLeftMouseDown);
        NSPoint point = [shown convertPointToScreen:down.locationInWindow];
        point.y = NSMaxY(NSScreen.screens.firstObject.frame) - point.y;
        [session pointer:kCGEventLeftMouseDown location:point];
        [session finish];
        assert(!performed);
        [session pointer:kCGEventLeftMouseUp location:point];
        [NSApp postEvent:mouse(close, NSEventTypeLeftMouseUp) atStart:YES];
        [shown sendEvent:down];
        assert(performed == a && performedAction == BMWindowClose);
        assert(!shown.visible);

        // Switching preview strings must refresh minimized badges, untitled fallbacks,
        // and hover control labels even on a panel with previously cached tiles.
        BMSetPreviewStrings("Minimized", "Untitled Window", "Close Window", "Minimize");
        BMSetPreviewStrings(NULL, "", NULL, NULL);
        BMWindow *untitledMinimized = [BMWindow new];
        untitledMinimized.title = @"";
        untitledMinimized.minimized = YES;
        BMWindow *untitledNormal = [BMWindow new];
        untitledNormal.title = @"";
        [panel presentWindows:@[untitledMinimized, untitledNormal] selected:0 screen:screen dockIcon:NSZeroRect thumbnails:YES];
        NSButton *minActivate = button(panel.contentView, @"Untitled Window");
        assert(minActivate && textField(panel.contentView, @"Minimized") && !textField(panel.contentView, @"已最小化"));
        [panel sendEvent:mouse(minActivate, NSEventTypeMouseMoved)];
        assert(button(minActivate.superview, @"Close Window") && !button(minActivate.superview, @"关闭窗口"));
        assert(!button(minActivate.superview, @"Minimize"));
        NSButton *normalActivate = nil;
        for (NSView *child in minActivate.superview.superview.subviews) {
            if (child == minActivate.superview) continue;
            normalActivate = button(child, @"Untitled Window");
            if (normalActivate) break;
        }
        assert(normalActivate);
        [panel sendEvent:mouse(normalActivate, NSEventTypeMouseMoved)];
        NSButton *localizedClose = button(normalActivate.superview, @"Close Window");
        NSButton *localizedMinimize = button(normalActivate.superview, @"Minimize");
        assert(localizedClose && localizedMinimize && !localizedClose.hidden && !localizedMinimize.hidden);
        assert(!button(normalActivate.superview, @"关闭窗口") && !button(normalActivate.superview, @"最小化"));
        [panel orderOut:nil];
        BMSetPreviewStrings("已最小化", "未命名窗口", "关闭窗口", "最小化");

        puts("Preview panel mouse tests passed");
    }
}
