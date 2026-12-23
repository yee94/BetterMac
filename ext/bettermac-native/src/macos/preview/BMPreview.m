#import "BMPreview.h"
#import <stdatomic.h>

typedef NS_ENUM(NSInteger, BMMode) { BMIdle, BMAllWindows, BMAppWindows, BMDockWindows };

// The tap runs off main. Publish only screen bounds and mode, never AppKit
// objects. If the display list is in flux, err on the side of a main-queue hit test.
enum { BMMaxDisplays = 8, BMDockBand = 160 };
static struct { atomic_int left, right, top, bottom; } displays[BMMaxDisplays];
static atomic_int displayCount;
static atomic_bool pointerNearEdge;
static _Atomic(BMMode) pointerMode;

static void updateDisplays(void) {
    NSArray<NSScreen *> *screens = NSScreen.screens;
    CGFloat top = NSMaxY(screens.firstObject.frame);
    atomic_store(&displayCount, 0);
    for (NSUInteger i = 0; i < MIN(screens.count, BMMaxDisplays); ++i) {
        NSRect frame = screens[i].frame;
        displays[i].left = NSMinX(frame);
        displays[i].right = NSMaxX(frame);
        displays[i].top = top - NSMaxY(frame);
        displays[i].bottom = top - NSMinY(frame);
    }
    atomic_store(&displayCount, (int)screens.count);
}

static bool nearDock(double x, double y) {
    int count = atomic_load(&displayCount);
    if (!count || count > BMMaxDisplays) return true;
    for (int i = 0; i < count; ++i) {
        int left = displays[i].left, right = displays[i].right, bottom = displays[i].bottom;
        if (x >= left && x < right && y >= displays[i].top && y < bottom)
            return x - left <= BMDockBand || right - x <= BMDockBand || bottom - y <= BMDockBand;
    }
    return false;
}

static NSScreen *screenAt(NSPoint point) {
    for (NSScreen *screen in NSScreen.screens) {
        if (NSPointInRect(point, screen.frame)) return screen;
    }
    return NSScreen.mainScreen;
}

// Maintain the original per-window order for the whole chord. In particular,
// adjacent windows belonging to the same PID are distinct steps in both modes.
static NSInteger nextIndex(NSInteger index, NSInteger count, NSInteger steps) {
    if (index < 0) index = steps < 0 ? 0 : -1;
    return ((index + steps) % count + count) % count;
}

@interface BMPreviewController : NSObject
@property(nonatomic) BOOL keyboardEnabled;
@property(nonatomic) BOOL dockEnabled;
@property(nonatomic, copy) NSSet<NSString *> *excluded;
@end

// All state below is confined to the main queue. A generation identifies the
// current query, including its delayed presentation and any pending release.
@implementation BMPreviewController {
    BMPreviewPanel *_panel;
    BMDock *_dock;
    BMThumbnails *_thumbnails;
    BMMode _mode;
    NSUInteger _generation;
    NSArray<BMWindow *> *_windows;
    NSInteger _selected;
    NSInteger _steps;
    BOOL _released;
    BOOL _showReady;
    BOOL _clickPending;
}

- (instancetype)init {
    if ((self = [super init])) {
        _thumbnails = [BMThumbnails new];
        _dock = [BMDock new];
        __weak typeof(self) weakSelf = self;
        _dock.onChange = ^(pid_t pid, NSRect icon) {
            [weakSelf dockChanged:pid icon:icon];
        };
        [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(invalidate:)
            name:NSApplicationDidChangeScreenParametersNotification object:nil];
        NSNotificationCenter *workspace = NSWorkspace.sharedWorkspace.notificationCenter;
        for (NSString *name in @[NSWorkspaceScreensDidSleepNotification, NSWorkspaceSessionDidResignActiveNotification,
                                 NSWorkspaceActiveSpaceDidChangeNotification]) {
            [workspace addObserver:self selector:@selector(invalidate:) name:name object:nil];
        }
    }
    return self;
}

- (void)hide {
    ++_generation;
    pointerMode = _mode = BMIdle;
    _windows = nil;
    _released = _showReady = _clickPending = NO;
    [_thumbnails cancel];
    if (_panel.visible) [_panel orderOut:nil];
}

- (void)cancel {
    [_dock cancel];
    [self hide];
}

- (void)invalidate:(NSNotification *)notification {
    [self cancel];
    [_thumbnails clear];
    if ([notification.name isEqual:NSApplicationDidChangeScreenParametersNotification]) updateDisplays();
}

- (void)perform:(BMWindow *)window action:(BMWindowAction)action {
    if (![_windows containsObject:window]) return;
    [self cancel];
    BMPerformWindowAction(window, action, ^{});
}

- (void)present:(NSRect)icon {
    NSScreen *screen = screenAt(NSIsEmptyRect(icon) ? NSEvent.mouseLocation : NSMakePoint(NSMidX(icon), NSMidY(icon)));
    if (!screen) { [self cancel]; return; }
    if (!_panel) {
        _panel = [BMPreviewPanel new];
        _dock.panel = _panel;
        __weak typeof(self) weakSelf = self;
        _panel.onAction = ^(BMWindow *window, BMWindowAction action) {
            [weakSelf perform:window action:action];
        };
        _panel.onHover = ^(NSInteger index) {
            BMPreviewController *owner = weakSelf;
            if (owner) owner->_selected = index;
        };
        __weak BMThumbnails *loader = _thumbnails;
        _panel.onViewportChanged = ^{ [loader viewportChanged]; };
    }
    BOOL capture = NO;
    if (@available(macOS 14.0, *)) capture = CGPreflightScreenCaptureAccess();
    if (capture) [_thumbnails prepareWindows:_windows];
    else [_thumbnails clear];
    [_panel presentWindows:_windows selected:_selected screen:screen dockIcon:icon thumbnails:capture];
    if (capture && _panel.visible) [_thumbnails load:_windows first:_selected into:_panel];
}

- (void)dockChanged:(pid_t)pid icon:(NSRect)icon {
    if (!_dockEnabled || (_mode != BMIdle && _mode != BMDockWindows)) return;
    if (pid <= 0) { [self hide]; return; }
    // Moving between icons should replace the content in the existing glass
    // panel. Do not order it out and flash the desktop between two results.
    [_thumbnails cancel];
    _windows = nil;
    pointerMode = _mode = BMDockWindows;
    NSUInteger generation = ++_generation;
    BMQueryWindows(pid, _excluded, ^(NSArray<BMWindow *> *windows) {
        if (generation != self->_generation) return;
        if (!windows.count) { [self hide]; return; }
        self->_windows = windows;
        self->_selected = -1;
        [self present:icon];
    });
}

- (void)pointer:(CGEventType)type location:(NSPoint)point {
    if (type == kCGEventLeftMouseUp) {
        if (!_clickPending) return;
        // The tap sees mouse-up before AppKit delivers the button action. A
        // cancelled drag has no action, so retire that session after delivery.
        NSUInteger generation = _generation;
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 75 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
            if (generation != self->_generation) return;
            self->_clickPending = NO;
            if (self->_released) [self cancel];
        });
    } else if (type == kCGEventLeftMouseDown || type == kCGEventRightMouseDown) {
        point.y = NSMaxY(NSScreen.screens.firstObject.frame) - point.y;
        if (!_panel.visible || !NSPointInRect(point, _panel.frame) || type == kCGEventRightMouseDown) {
            [self cancel];
        } else if (_mode == BMAllWindows || _mode == BMAppWindows) {
            _clickPending = YES;
        }
    } else if (_dockEnabled && (_mode == BMIdle || _mode == BMDockWindows)) {
        [_dock pointerMoved];
    }
}

- (void)finish {
    if (_mode != BMAllWindows && _mode != BMAppWindows) return;
    if (_clickPending || !_windows) {
        // A pending mouse action owns confirmation, including close/minimize.
        // A quick tap must still switch when enumeration finishes, without
        // showing a panel or requesting any thumbnails in the meantime.
        _released = YES;
        return;
    }
    [self perform:_windows[_selected] action:BMWindowActivate];
}

- (void)start:(BMMode)mode steps:(NSInteger)steps {
    // Switching scope while Command is held should keep the same glass surface
    // on screen. Only the first chord needs the quick-tap delay.
    BOOL changingScope = (_mode == BMAllWindows || _mode == BMAppWindows) && _panel.visible && !_released;
    if (changingScope) {
        ++_generation;
        [_thumbnails cancel];
        _windows = nil;
        _clickPending = NO;
        _showReady = YES;
    } else {
        [self cancel];
    }
    pid_t pid = 0;
    if (mode == BMAppWindows) {
        pid = NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
        if (pid <= 0) { [self cancel]; return; }
    }
    pointerMode = _mode = mode;
    _steps = steps;
    NSUInteger generation = _generation;
    if (!_showReady) {
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 115 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
            if (generation != self->_generation || self->_released) return;
            self->_showReady = YES;
            if (self->_windows) [self present:NSZeroRect];
        });
    }
    BMQueryWindows(pid, _excluded, ^(NSArray<BMWindow *> *windows) {
        if (generation != self->_generation) return;
        if (!windows.count) { [self cancel]; return; }
        self->_windows = windows;
        NSInteger focus = -1;
        for (NSUInteger i = 0; i < windows.count; ++i) {
            if (windows[i].focused) { focus = i; break; }
        }
        self->_selected = nextIndex(focus, windows.count, self->_steps);
        if (self->_released) [self finish];
        else if (self->_showReady) [self present:NSZeroRect];
    });
}

- (void)key:(uint16_t)key reverse:(BOOL)reverse {
    if (!_keyboardEnabled) return;
    NSInteger delta = reverse ? -1 : 1;
    if (key == 48 || key == 50) {
        BMMode mode = key == 48 ? BMAllWindows : BMAppWindows;
        if (mode != _mode || _released) {
            [self start:mode steps:delta];
            return;
        }
    } else {
        if (_mode != BMAllWindows && _mode != BMAppWindows) return;
        NSInteger columns = _panel.visible ? MAX(1, _panel.columns) : 1;
        if (columns >= (NSInteger)_windows.count) columns = 1;
        if (key == 123) delta = -1;
        if (key == 125) delta = columns;
        if (key == 126) delta = -columns;
    }
    if (!_windows) { _steps += delta; return; }
    _selected = nextIndex(_selected, _windows.count, delta);
    if (_panel.visible) [_panel selectIndex:_selected];
}
@end

static BMPreviewController *controller;

void BMConfigurePreview(bool keyboard, bool dock, const uint8_t *excluded, size_t length) {
    NSData *data = [[NSData alloc] initWithBytes:excluded length:length];
    dispatch_async(dispatch_get_main_queue(), ^{
        if (!controller && (keyboard || dock)) controller = [BMPreviewController new];
        [controller invalidate:nil];
        controller.keyboardEnabled = keyboard;
        controller.dockEnabled = dock;
        pointerNearEdge = false;
        if (dock) updateDisplays();
        NSArray *ids = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
        controller.excluded = [NSSet setWithArray:ids ?: @[]];
        if (controller) BMConfigureWindowTracking(keyboard && AXIsProcessTrusted(), controller.excluded);
    });
}

void BMPreviewKey(uint16_t key, bool reverse) {
    dispatch_async(dispatch_get_main_queue(), ^{ [controller key:key reverse:reverse]; });
}

void BMPreviewFinish(bool commit) {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (commit) [controller finish];
        else [controller cancel];
    });
}

void BMPreviewPointer(CGEventType type, double x, double y) {
    BMMode mode = atomic_load_explicit(&pointerMode, memory_order_relaxed);
    if (type != kCGEventMouseMoved) {
        if (mode == BMIdle && !atomic_load_explicit(&pointerNearEdge, memory_order_relaxed)) return;
        if (type == kCGEventLeftMouseUp && (mode == BMIdle || mode == BMDockWindows)) return;
        dispatch_async(dispatch_get_main_queue(), ^{ [controller pointer:type location:NSMakePoint(x, y)]; });
        return;
    }
    if (mode == BMAllWindows || mode == BMAppWindows) return;
    bool near = nearDock(x, y);
    bool wasNear = atomic_load_explicit(&pointerNearEdge, memory_order_relaxed);
    if (near != wasNear) atomic_store_explicit(&pointerNearEdge, near, memory_order_relaxed);
    // Send a final leave event to invalidate an armed hover. While a preview
    // is visible, keep tracking across the gap even outside the edge band.
    if (!near && !wasNear && mode != BMDockWindows) return;
    // Sample the latest cursor position once per burst. No idle polling or
    // allocation per mouse event on high-rate devices.
    static atomic_bool queued;
    if (atomic_exchange_explicit(&queued, true, memory_order_relaxed)) return;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 24 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        atomic_store_explicit(&queued, false, memory_order_relaxed);
        [controller pointer:kCGEventMouseMoved location:NSZeroPoint];
    });
}
