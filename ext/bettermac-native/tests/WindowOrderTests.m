// Exercise the private ordering routine without exposing AX state in the public
// header or relying on the set of apps running on a developer's desktop.
#import "../src/macos/preview/BMWindow.m"
#include <assert.h>

static NSDictionary *metadata(BMWindow *window) {
    return @{(__bridge id)kCGWindowNumber: @(window.windowID),
             (__bridge id)kCGWindowOwnerPID: @(window.pid),
             (__bridge id)kCGWindowIsOnscreen: @YES};
}

int main(void) {
    @autoreleasepool {
        BMWindow *a = [BMWindow new], *b = [BMWindow new], *c = [BMWindow new], *alias = [BMWindow new];
        a.pid = b.pid = alias.pid = 10;
        c.pid = 20;
        a.windowID = alias.windowID = 100;
        b.windowID = 101;
        c.windowID = 102;
        a.element = @"a";
        b.element = @"b";
        c.element = @"c";
        alias.element = @"tab";
        a.title = b.title = @"同名窗口";
        b.focused = YES;
        recentElements = [@[b.element, a.element, c.element] mutableCopy];

        // A was used immediately before B, even though the other application
        // C is above A in WindowServer's stacking order. A's alias is a tab.
        NSArray *info = @[metadata(b), metadata(c), metadata(a)];
        NSArray *expected = @[b, a, c];
        NSArray *sorted = BMOrderWindows(@[c, b, a, alias], info, 10);
        assert([sorted isEqual:expected]);
        assert(b.focused && !a.focused && !c.focused);
        assert(a.windowID == 100 && b.windowID == 101 && c.windowID == 102);

        BMWindow *separate = [a snapshotCopy];
        separate.focused = YES;
        assert(!a.focused && separate.windowID == a.windowID && separate.element == a.element);
        NSDictionary *before = BMWindowSignatures(info);
        NSDictionary *after = BMWindowSignatures(@[metadata(c), metadata(a)]);
        assert(![before[@10] isEqual:after[@10]] && [before[@20] isEqual:after[@20]]);

        // Without a verified capture ID the AX targets are still distinct.
        sorted = BMOrderWindows(@[a, b, c], @[], 10);
        assert([sorted isEqual:expected]);
        assert(!a.windowID && !b.windowID && !c.windowID);
        puts("Window ordering tests passed");
    }
}
