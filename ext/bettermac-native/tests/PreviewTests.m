// Exercise the public input bridge on the main queue. Substitute only the AX
// boundary so a regression can never activate or close a user's real window.
#import "../src/macos/preview/BMPreview.h"
#include <assert.h>

@implementation BMWindow
@end

static pid_t queriedPID;
static void (^resolve)(NSArray<BMWindow *> *);
static BMWindow *activated;

void BMConfigureWindowTracking(bool enabled, NSSet<NSString *> *excluded) {}

void BMQueryWindows(pid_t pid, NSSet<NSString *> *excluded, void (^completion)(NSArray<BMWindow *> *)) {
    assert([excluded containsObject:@"excluded.app"]);
    queriedPID = pid;
    resolve = [completion copy];
}

void BMPerformWindowAction(BMWindow *window, BMWindowAction action, void (^completion)(void)) {
    assert(action == BMWindowActivate);
    activated = window;
    completion();
}

static void drain(void) {
    __block BOOL done = NO;
    dispatch_async(dispatch_get_main_queue(), ^{ done = YES; });
    while (!done) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.1, true);
}

int main(void) {
    @autoreleasepool {
        const uint8_t excluded[] = "[\"excluded.app\"]";
        BMConfigurePreview(true, true, excluded, sizeof(excluded) - 1);
        BMWindow *a = [BMWindow new], *b = [BMWindow new], *c = [BMWindow new];
        a.pid = b.pid = 100;
        a.windowID = 1;
        b.windowID = 2;
        c.pid = 200;
        c.windowID = 3;
        b.focused = YES;
        NSArray *windows = @[b, a, c];

        // B and A belong to the same app. Releasing before AX replies must
        // return to A rather than skipping to the next application C.
        BMPreviewKey(48, false);
        BMPreviewFinish(true);
        drain();
        assert(queriedPID == 0 && resolve && !activated);
        resolve(windows);
        assert(activated == a);

        activated = nil;
        BMPreviewKey(48, false);
        BMPreviewKey(48, false);
        drain();
        resolve(windows);
        BMPreviewFinish(true);
        drain();
        assert(activated == c);

        activated = nil;
        BMPreviewKey(48, true);
        BMPreviewFinish(true);
        drain();
        resolve(windows);
        assert(activated == c);

        activated = nil;
        BMPreviewKey(48, false);
        BMPreviewFinish(false);
        drain();
        resolve(windows);
        assert(!activated);

        // A delayed callback from a cancelled session cannot switch focus.
        BMPreviewKey(48, false);
        drain();
        void (^stale)(NSArray *) = resolve;
        BMPreviewFinish(false);
        BMPreviewKey(48, true);
        BMPreviewFinish(true);
        drain();
        stale(windows);
        assert(!activated);
        resolve(@[]);
        assert(!activated);

        pid_t front = NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
        if (front > 0) {
            BMPreviewKey(50, false);
            BMPreviewFinish(true);
            drain();
            assert(queriedPID == front);
            resolve(@[b, a]);
            assert(activated == a);
        }
        activated = nil;
        BMPreviewKey(48, false);
        BMPreviewFinish(true);
        BMConfigurePreview(false, false, excluded, sizeof(excluded) - 1);
        drain();
        resolve(windows);
        assert(!activated);
        puts("Window preview session tests passed");
    }
}
