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
        puts("Thumbnail cache and cancellation tests passed");
    }
}
