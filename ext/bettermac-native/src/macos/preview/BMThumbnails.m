#import "BMPreview.h"
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <VideoToolbox/VTUtilities.h>

// Keep an old image while refreshing it, never an image for another document.
static const NSTimeInterval BMImageLifetime = 60;
static const NSInteger BMCaptureLimit = 2;

@interface BMThumbnail : NSObject
@property(nonatomic, strong) NSImage *image;
@property(nonatomic, copy) NSString *title;
@property(nonatomic) NSTimeInterval captured;
@property(nonatomic) NSTimeInterval retryAfter;
@property(nonatomic) BOOL minimized;
@end
@implementation BMThumbnail
@end

static NSNumber *imageKey(BMWindow *window) {
    return @(((uint64_t)(uint32_t)window.pid << 32) | window.windowID);
}

// Main queue only. The image cache is shared across Dock and keyboard sessions.
// No capture stream or refresh timer runs in the background.
@implementation BMThumbnails {
    NSCache<NSNumber *, BMThumbnail *> *_images;
    NSMutableDictionary<NSNumber *, BMWindow *> *_capturing;
    NSDictionary<NSNumber *, BMWindow *> *_visible;
    NSMutableArray<BMWindow *> *_pending;
    NSDictionary<NSNumber *, id> *_sources;
    __weak BMPreviewPanel *_panel;
    NSTimer *_expiry;
    NSUInteger _epoch;
    BOOL _scanning;
    BOOL _viewportQueued;
}

- (instancetype)init {
    if ((self = [super init])) {
        _images = [NSCache new];
        _images.countLimit = 48;
        _images.totalCostLimit = 16 * 1024 * 1024;
        _capturing = [NSMutableDictionary dictionary];
    }
    return self;
}

- (void)cancel {
    if (!_panel) return;
    _pending = nil;
    _sources = nil;
    _visible = nil;
    _panel = nil;
    __weak typeof(self) weakSelf = self;
    _expiry = [NSTimer scheduledTimerWithTimeInterval:BMImageLifetime repeats:NO block:^(NSTimer * __unused timer) {
        [weakSelf clear];
    }];
}

- (void)clear {
    [self cancel];
    [_expiry invalidate];
    _expiry = nil;
    ++_epoch;
    _scanning = NO;
    [_capturing removeAllObjects];
    [_images removeAllObjects];
}

- (BMThumbnail *)cached:(BMWindow *)window now:(NSTimeInterval)now {
    if (!window.windowID) return nil;
    BMThumbnail *entry = [_images objectForKey:imageKey(window)];
    if (!entry || ![entry.title isEqual:window.title]) return nil;
    if (entry.image && now - entry.captured >= BMImageLifetime) return nil;
    return entry;
}

// Called before orderFront so a cache hit is part of the very first frame.
- (void)prepareWindows:(NSArray<BMWindow *> *)windows {
    NSTimeInterval now = NSProcessInfo.processInfo.systemUptime;
    for (BMWindow *window in windows) window.initialThumbnail = [self cached:window now:now].image;
}

- (void)load:(NSArray<BMWindow *> *)windows first:(NSInteger)index into:(BMPreviewPanel *)panel {
    [self cancel];
    [_expiry invalidate];
    _expiry = nil;
    _panel = panel;
    BMWindow *first = index >= 0 && index < (NSInteger)windows.count ? windows[index] : nil;
    [self updateVisible:first];
}

- (void)viewportChanged {
    if (!_panel || _viewportQueued) return;
    _viewportQueued = YES;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 32 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        self->_viewportQueued = NO;
        if (self->_panel) [self updateVisible:nil];
    });
}

- (void)updateVisible:(BMWindow *)first {
    if (@available(macOS 14.0, *)) {
        NSTimeInterval now = NSProcessInfo.processInfo.systemUptime;
        NSMutableDictionary *visible = [NSMutableDictionary dictionary];
        _pending = [NSMutableArray array];
        for (BMWindow *window in _panel.visibleWindows) {
            if (!window.windowID) continue;
            NSNumber *key = imageKey(window);
            visible[key] = window;
            BMThumbnail *entry = [self cached:window now:now];
            // A capture from an earlier session may have finished while this
            // row was scrolled out of view. Apply it once on re-entry.
            if (entry.image && window.initialThumbnail != entry.image) {
                window.initialThumbnail = entry.image;
                [_panel setThumbnail:entry.image forWindow:window];
            }
            NSTimeInterval freshness = window.minimized ? BMImageLifetime : window.focused ? 2 : 12;
            if (entry && (now < entry.retryAfter || (entry.image && now - entry.captured < freshness
                && (!entry.minimized || window.minimized)))) continue;
            if ([_capturing[key].title isEqual:window.title]) continue;
            if (window == first) [_pending insertObject:window atIndex:0];
            else [_pending addObject:window];
        }
        _visible = visible;
        if (!_pending.count || _scanning) return;
        if (_sources) { [self drain]; return; }
        _scanning = YES;
        NSUInteger epoch = _epoch;
        [SCShareableContent getShareableContentExcludingDesktopWindows:YES onScreenWindowsOnly:NO
            completionHandler:^(SCShareableContent *content, NSError * __unused error) {
                NSMutableDictionary *sources = [NSMutableDictionary dictionary];
                for (SCWindow *source in content.windows) sources[@(source.windowID)] = source;
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (epoch != self->_epoch) return;
                    self->_scanning = NO;
                    if (!self->_pending.count) return;
                    self->_sources = sources;
                    [self drain];
                });
            }];
    }
}

- (void)store:(CGImageRef)image forWindow:(BMWindow *)window {
    NSTimeInterval now = NSProcessInfo.processInfo.systemUptime;
    NSNumber *key = imageKey(window);
    BMThumbnail *entry = [self cached:window now:now] ?: [BMThumbnail new];
    entry.title = window.title;
    if (!image) {
        // A minimized or protected window may be unavailable on every open.
        entry.retryAfter = now + 3;
        if (!entry.image) [_images setObject:entry forKey:key];
        return;
    }
    entry.image = [[NSImage alloc] initWithCGImage:image size:NSZeroSize];
    entry.captured = now;
    entry.retryAfter = 0;
    entry.minimized = window.minimized;
    [_images setObject:entry forKey:key cost:CGImageGetBytesPerRow(image) * CGImageGetHeight(image)];
    BMWindow *target = _visible[key];
    if ([target.title isEqual:window.title]) {
        target.initialThumbnail = entry.image;
        [_panel setThumbnail:entry.image forWindow:target];
    }
}

- (void)drain API_AVAILABLE(macos(14.0)) {
    while (_capturing.count < BMCaptureLimit && _pending.count && _sources) {
        BMWindow *window = _pending.firstObject;
        NSNumber *key = imageKey(window);
        if (_capturing[key]) return;
        [_pending removeObjectAtIndex:0];
        SCWindow *source = _sources[@(window.windowID)];
        if (source.owningApplication.processID != window.pid || NSIsEmptyRect(source.frame)) {
            [self store:NULL forWindow:window];
            continue;
        }
        SCContentFilter *filter = [[SCContentFilter alloc] initWithDesktopIndependentWindow:source];
        SCStreamConfiguration *config = [SCStreamConfiguration new];
        CGSize size = source.frame.size;
        CGFloat scale = MIN(416 / size.width, 232 / size.height);
        config.width = MAX(1, round(size.width * scale));
        config.height = MAX(1, round(size.height * scale));
        config.showsCursor = NO;
        config.ignoreShadowsSingleWindow = YES;
        NSUInteger epoch = _epoch;
        _capturing[key] = window;
        void (^finish)(CGImageRef) = ^(CGImageRef image) {
            CGImageRef retained = image ? CGImageRetain(image) : NULL;
            dispatch_async(dispatch_get_main_queue(), ^{
                if (epoch == self->_epoch) {
                    [self->_capturing removeObjectForKey:key];
                    [self store:retained forWindow:window];
                    [self drain];
                }
                if (retained) CGImageRelease(retained);
            });
        };
        [SCScreenshotManager captureImageWithFilter:filter configuration:config
            completionHandler:^(CGImageRef image, NSError *error) {
                // A fullscreen window in an inactive Space can still supply a
                // single sample even when the image API reports -3811. Keep
                // the same verified filter, size and in-flight slot for both.
                if (image || error.code != SCStreamErrorInternalError || ![error.domain isEqual:SCStreamErrorDomain]) {
                    finish(image);
                    return;
                }
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (epoch != self->_epoch) return;
                    if (![self->_visible[key].title isEqual:window.title]) {
                        [self->_capturing removeObjectForKey:key];
                        [self drain];
                        return;
                    }
                    [SCScreenshotManager captureSampleBufferWithFilter:filter configuration:config
                        completionHandler:^(CMSampleBufferRef sample, NSError *failure) {
                            CVImageBufferRef pixels = sample && !failure ? CMSampleBufferGetImageBuffer(sample) : NULL;
                            CGImageRef frame = NULL;
                            if (pixels) VTCreateCGImageFromCVPixelBuffer(pixels, NULL, &frame);
                            finish(frame);
                            if (frame) CGImageRelease(frame);
                        }];
                });
            }];
    }
}
@end
