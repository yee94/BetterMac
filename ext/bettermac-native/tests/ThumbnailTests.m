#import "../src/macos/preview/BMPreview.h"
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#include <assert.h>

// Replace the system capture boundary, keeping queueing and image lifetimes real.
@implementation BMWindow
@end

static NSInteger scans, captures, updates;
static NSArray *sources;
static NSImage *fixture;
static BOOL pauseCapture;
static void (^resumeCapture)(CGImageRef, NSError *);
static void (^resumeSample)(CMSampleBufferRef, NSError *);
static NSInteger samples;

@interface TestSource : NSObject
@property CGWindowID windowID;
@property pid_t processID;
@end
@implementation TestSource
- (TestSource *)owningApplication { return self; }
- (CGRect)frame { return CGRectMake(0, 0, 960, 640); }
@end

@interface TestContent : NSObject
@end
@implementation TestContent
- (NSArray *)windows { return sources; }
+ (void)getShareableContentExcludingDesktopWindows:(BOOL)desktop onScreenWindowsOnly:(BOOL)visible
                                completionHandler:(void (^)(TestContent *, NSError *))completion {
    ++scans;
    completion([TestContent new], nil);
}
@end

@interface TestFilter : NSObject
@end
@implementation TestFilter
- (instancetype)initWithDesktopIndependentWindow:(id)window { return [super init]; }
@end

@interface TestCapture : NSObject
@end
@implementation TestCapture
+ (void)captureImageWithFilter:(id)filter configuration:(id)config
             completionHandler:(void (^)(CGImageRef, NSError *))completion {
    ++captures;
    if (pauseCapture) resumeCapture = [completion copy];
    else completion([fixture CGImageForProposedRect:NULL context:nil hints:nil], nil);
}
+ (void)captureSampleBufferWithFilter:(id)filter configuration:(SCStreamConfiguration *)config
                    completionHandler:(void (^)(CMSampleBufferRef, NSError *))completion {
    assert(filter && !resumeSample && config.width <= 416 && config.height <= 232);
    ++samples;
    resumeSample = [completion copy];
}
@end

#define SCShareableContent TestContent
#define SCContentFilter TestFilter
#define SCScreenshotManager TestCapture
#import "../src/macos/preview/BMThumbnails.m"

@interface TestPanel : NSObject
@property(copy) NSArray<BMWindow *> *visibleWindows;
@end
@implementation TestPanel
- (void)setThumbnail:(NSImage *)image forWindow:(BMWindow *)window {
    assert(image);
    ++updates;
}
@end

static void drain(void) {
    for (int i = 0; i < 20; ++i) {
        __block BOOL done = NO;
        dispatch_async(dispatch_get_main_queue(), ^{ done = YES; });
        while (!done) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.1, true);
    }
}

static void deliverSample(void) {
    CVPixelBufferRef pixels = NULL;
    CMVideoFormatDescriptionRef format = NULL;
    CMSampleBufferRef sample = NULL;
    CMSampleTimingInfo timing = {kCMTimeInvalid, kCMTimeZero, kCMTimeInvalid};
    assert(CVPixelBufferCreate(NULL, 64, 36, kCVPixelFormatType_32BGRA, NULL, &pixels) == 0);
    assert(CMVideoFormatDescriptionCreateForImageBuffer(NULL, pixels, &format) == 0);
    assert(CMSampleBufferCreateReadyWithImageBuffer(NULL, pixels, format, &timing, &sample) == 0);
    resumeSample(sample, nil);
    resumeSample = nil;
    CFRelease(sample);
    CFRelease(format);
    CFRelease(pixels);
    drain();
}

int main(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        fixture = [NSImage imageNamed:NSImageNameApplicationIcon];
        NSMutableArray<BMWindow *> *apps = [NSMutableArray array];
        NSMutableArray *all = [NSMutableArray array];
        for (int i = 1; i <= 18; ++i) {
            BMWindow *window = [BMWindow new];
            TestSource *source = [TestSource new];
            source.processID = window.pid = 321;
            source.windowID = window.windowID = i;
            window.title = @(i).stringValue;
            [apps addObject:window];
            [all addObject:source];
        }
        sources = all;
        BMThumbnails *loader = [BMThumbnails new];
        TestPanel *panel = [TestPanel new];
        panel.visibleWindows = [apps subarrayWithRange:NSMakeRange(0, 6)];
        for (int i = 0; i < 5; ++i) {
            [loader prepareWindows:apps];
            for (int j = 0; j < 18; ++j) assert((apps[j].initialThumbnail != nil) == (i > 0 && j < 6));
            [loader load:apps first:0 into:(BMPreviewPanel *)panel];
            drain();
            [loader cancel];
        }
        printf("5 opens, 18 windows, 6 visible: %ld source scans, %ld captures, %ld tile updates\n", (long)scans, (long)captures, (long)updates);
        fflush(stdout);
        assert(scans == 1 && captures == 6 && updates == 6);

        // A different title or process cannot inherit the previous document's image.
        apps[0].title = @"changed";
        apps[1].pid = 888;
        [loader prepareWindows:apps];
        assert(!apps[0].initialThumbnail && !apps[1].initialThumbnail && apps[2].initialThumbnail);
        [loader load:apps first:0 into:(BMPreviewPanel *)panel];
        drain();
        assert(scans == 2 && captures == 7 && updates == 7);

        // Scroll by one card. Coalesce bounds changes and use the existing source list.
        panel.visibleWindows = [apps subarrayWithRange:NSMakeRange(1, 6)];
        for (int i = 0; i < 20; i++) [loader viewportChanged];
        CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.09, false);
        drain();
        assert(scans == 2 && captures == 8 && updates == 8);

        // Closing and reopening while a capture is in flight must not submit it twice.
        pauseCapture = YES;
        panel.visibleWindows = @[apps[7]];
        [loader load:apps first:7 into:(BMPreviewPanel *)panel];
        drain();
        assert(captures == 9 && resumeCapture);
        [loader cancel];
        [loader load:apps first:7 into:(BMPreviewPanel *)panel];
        drain();
        assert(captures == 9);
        resumeCapture([fixture CGImageForProposedRect:NULL context:nil hints:nil], nil);
        resumeCapture = nil;
        drain();
        assert(updates == 9);

        // Permission loss / sleep purges the cache, including late completions.
        panel.visibleWindows = @[apps[8]];
        [loader load:apps first:8 into:(BMPreviewPanel *)panel];
        drain();
        assert(resumeCapture);
        [loader clear];
        resumeCapture([fixture CGImageForProposedRect:NULL context:nil hints:nil], nil);
        resumeCapture = nil;
        drain();
        [loader prepareWindows:apps];
        for (BMWindow *window in apps) assert(!window.initialThumbnail);
        assert(updates == 9);

        // A visible refresh must leave the last good frame in place, including
        // if the source temporarily fails. Simulate age without a real sleep.
        pauseCapture = NO;
        BMWindow *active = apps[9];
        active.focused = YES;
        panel.visibleWindows = @[active];
        [loader load:apps first:9 into:(BMPreviewPanel *)panel];
        drain();
        [loader cancel];
        NSTimeInterval now = NSProcessInfo.processInfo.systemUptime;
        BMThumbnail *stale = [loader cached:active now:now];
        NSImage *oldFrame = stale.image;
        assert(oldFrame && updates == 10);
        stale.captured = now - 4;
        active.initialThumbnail = nil;
        [loader prepareWindows:apps];
        assert(active.initialThumbnail == oldFrame);
        pauseCapture = YES;
        [loader load:apps first:9 into:(BMPreviewPanel *)panel];
        drain();
        assert(resumeCapture && updates == 10 && active.initialThumbnail == oldFrame);
        resumeCapture(NULL, nil);
        resumeCapture = nil;
        drain();
        NSInteger before = scans;
        [loader cancel];
        [loader prepareWindows:apps];
        [loader load:apps first:9 into:(BMPreviewPanel *)panel];
        drain();
        assert(scans == before && !resumeCapture && active.initialThumbnail == oldFrame);
        stale.captured = now - 61;
        [loader prepareWindows:apps];
        assert(!active.initialThumbnail);
        [loader clear];
        assert(samples == 0);

        // Inactive fullscreen Space: a failed image can still yield one frame.
        NSError *internal = [NSError errorWithDomain:SCStreamErrorDomain code:SCStreamErrorInternalError userInfo:nil];
        [loader load:apps first:9 into:(BMPreviewPanel *)panel];
        drain();
        resumeCapture(NULL, internal);
        resumeCapture = nil;
        drain();
        assert(samples == 1 && resumeSample);
        [loader cancel];
        [loader load:apps first:9 into:(BMPreviewPanel *)panel];
        drain();
        assert(!resumeCapture && samples == 1);
        deliverSample();
        assert(updates == 11 && active.initialThumbnail.size.width == 64);
        [loader cancel];
        [loader prepareWindows:apps];
        [loader load:apps first:9 into:(BMPreviewPanel *)panel];
        drain();
        assert(active.initialThumbnail && !resumeCapture && samples == 1);
        [loader clear];

        // Never start a fallback for denied access, a different error domain,
        // or a closed panel. A late sample must not resurrect a purged image.
        for (NSError *error in @[[NSError errorWithDomain:SCStreamErrorDomain code:SCStreamErrorUserDeclined userInfo:nil],
                                 [NSError errorWithDomain:@"other" code:SCStreamErrorInternalError userInfo:nil], internal]) {
            [loader load:apps first:9 into:(BMPreviewPanel *)panel];
            drain();
            if (error == internal) [loader cancel];
            resumeCapture(NULL, error);
            resumeCapture = nil;
            drain();
            assert(samples == 1 && !resumeSample);
            [loader clear];
        }
        [loader load:apps first:9 into:(BMPreviewPanel *)panel];
        drain();
        resumeCapture(NULL, internal);
        resumeCapture = nil;
        drain();
        assert(samples == 2 && resumeSample);
        [loader clear];
        deliverSample();
        [loader prepareWindows:apps];
        assert(!active.initialThumbnail && updates == 11);
        puts("Thumbnail cache and cancellation tests passed");
    }
}
