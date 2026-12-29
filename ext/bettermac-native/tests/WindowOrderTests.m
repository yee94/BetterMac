// Exercise the private ordering routine without exposing AX state in the public
// header or relying on the set of apps running on a developer's desktop.
#import "../src/macos/preview/BMWindow.m"
#include <assert.h>

static NSDictionary *metadata(BMWindow *window) {
    return @{(__bridge id)kCGWindowNumber: @(window.windowID),
             (__bridge id)kCGWindowOwnerPID: @(window.pid),
             (__bridge id)kCGWindowIsOnscreen: @YES};
}

static BMWindow *makeWindow(pid_t pid, CGWindowID windowID, id element, BOOL focused) {
    BMWindow *w = [BMWindow new];
    w.pid = pid;
    w.windowID = windowID;
    w.element = element;
    w.title = @"窗口";
    w.focused = focused;
    return w;
}

static BMCGSConnectionID mockMainConnection(void) { return 1; }
static CFArrayRef mockCopySpacesForWindows(BMCGSConnectionID cid, int selector, CFArrayRef wids) {
    (void)cid; (void)selector;
    NSArray *list = (__bridge NSArray *)wids;
    NSNumber *wid = list.firstObject;
    if (wid.unsignedIntValue == 701 || wid.unsignedIntValue == 702) {
        return (__bridge_retained CFArrayRef)@[@1];
    }
    return (__bridge_retained CFArrayRef)@[];
}
static CGError mockWindowIsOrderedIn(BMCGSConnectionID cid, CGWindowID wid, Boolean *orderedIn) {
    (void)cid;
    if (orderedIn) *orderedIn = (wid == 702 || wid == 703);
    return kCGErrorSuccess;
}

static void testLauncherWindowCycling(void) {
    // 1. Background 2-window app: W1 -> W2 -> W1 -> W2 in combo window (never hides).
    BMWindow *y1 = makeWindow(40, 101, @"y1", NO);
    BMWindow *y2 = makeWindow(40, 102, @"y2", NO);
    BMAppCycleState *state = nil;
    BMWindow *target = nil;

    BMCycleDecision d = BMNextCycleStep(40, NO, @[y1, y2], 10.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == y1 && state != nil);

    y1.focused = YES; y2.focused = NO;
    d = BMNextCycleStep(40, YES, @[y1, y2], 11.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == y2);

    y1.focused = NO; y2.focused = YES;
    d = BMNextCycleStep(40, YES, @[y2, y1], 12.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == y1);

    y1.focused = YES; y2.focused = NO;
    d = BMNextCycleStep(40, YES, @[y1, y2], 13.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == y2);

    // 2. Background 3-window app: cycles W1 -> W2 -> W3 -> W1 -> W2 cleanly even as WindowServer reorders MRU.
    state = nil;
    BMWindow *w1 = makeWindow(42, 201, @"w1", NO);
    BMWindow *w2 = makeWindow(42, 202, @"w2", NO);
    BMWindow *w3 = makeWindow(42, 203, @"w3", NO);

    d = BMNextCycleStep(42, NO, @[w1, w2, w3], 20.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w1);

    w1.focused = YES; w2.focused = NO; w3.focused = NO;
    d = BMNextCycleStep(42, YES, @[w1, w2, w3], 21.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w2);

    w1.focused = NO; w2.focused = YES; w3.focused = NO;
    d = BMNextCycleStep(42, YES, @[w2, w1, w3], 22.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w3);

    w1.focused = NO; w2.focused = NO; w3.focused = YES;
    d = BMNextCycleStep(42, YES, @[w3, w2, w1], 23.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w1);

    w1.focused = YES; w2.focused = NO; w3.focused = NO;
    d = BMNextCycleStep(42, YES, @[w1, w3, w2], 24.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w2);

    // 3. Combo timeout (> 3.0s) resets cycle progress instead of continuing the old pass.
    //    Here W1 -> W2 happened at t=30..31; at t=36 (5s later), MRU is [W2, W1, W3],
    //    so a fresh combo starts at W2 and jumps to W1 (not W3 from the stale pass).
    state = nil;
    w1.focused = YES; w2.focused = NO; w3.focused = NO;
    d = BMNextCycleStep(42, YES, @[w1, w2, w3], 30.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w2);
    w1.focused = NO; w2.focused = YES; w3.focused = NO;
    d = BMNextCycleStep(42, YES, @[w2, w1, w3], 35.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w1);
    // Continuing within the new combo (1s later) moves to W3.
    w1.focused = YES; w2.focused = NO; w3.focused = NO;
    d = BMNextCycleStep(42, YES, @[w1, w2, w3], 36.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w3);

    // 4. Single-window app stays focused (never hides).
    state = nil;
    BMWindow *solo = makeWindow(50, 301, @"solo", YES);
    d = BMNextCycleStep(50, YES, @[solo], 40.0, &state, &target);
    assert(d == BMCycleDecisionKeepFocus && state == nil);

    // 5. Dynamic window open and close mid-cycle.
    state = nil;
    w1.focused = YES; w2.focused = NO; w3.focused = NO;
    d = BMNextCycleStep(42, YES, @[w1, w2, w3], 50.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w2);
    BMWindow *w4 = makeWindow(42, 204, @"w4", NO);
    w1.focused = NO; w2.focused = YES;
    d = BMNextCycleStep(42, YES, @[w2, w1, w4], 51.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w4);
    w2.focused = NO; w4.focused = YES;
    d = BMNextCycleStep(42, YES, @[w4, w2, w1], 52.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w1);

    // 6. Rapid press while AX focus still reports the previous window keeps advancing.
    state = nil;
    w1.focused = YES; w2.focused = NO; w3.focused = NO;
    d = BMNextCycleStep(42, YES, @[w1, w2, w3], 60.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w2);
    d = BMNextCycleStep(42, YES, @[w1, w2, w3], 60.2, &state, &target);
    assert(d == BMCycleDecisionActivate && target == w3);

    // 7. All windows minimized (no focused window): restores each window in sequence.
    state = nil;
    BMWindow *m1 = makeWindow(60, 0, @"m1", NO);
    BMWindow *m2 = makeWindow(60, 0, @"m2", NO);
    m1.minimized = YES; m2.minimized = YES;
    d = BMNextCycleStep(60, YES, @[m1, m2], 70.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == m1);
    m1.minimized = NO; m1.focused = YES;
    d = BMNextCycleStep(60, YES, @[m1, m2], 71.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == m2);
    m1.focused = NO; m2.minimized = NO; m2.focused = YES;
    d = BMNextCycleStep(60, YES, @[m2, m1], 72.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == m1);

    // 8. Cross-Space / CG-only windows (nil AX element) still order by recentWindowIDs and cycle cleanly.
    state = nil;
    recentElements = nil;
    recentWindowIDs = [@[@(402), @(401)] mutableCopy];
    BMWindow *cg1 = makeWindow(70, 401, nil, NO);
    BMWindow *cg2 = makeWindow(70, 402, nil, NO);
    NSArray *cgInfo = @[metadata(cg1), metadata(cg2)];
    NSArray *cgSorted = BMOrderWindows(@[cg1, cg2], cgInfo, 99);
    assert([cgSorted isEqual:(@[cg2, cg1])]);
    d = BMNextCycleStep(70, NO, cgSorted, 80.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == cg2);
    cg2.focused = YES; cg1.focused = NO;
    d = BMNextCycleStep(70, YES, @[cg2, cg1], 81.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == cg1);
    cg2.focused = NO; cg1.focused = YES;
    d = BMNextCycleStep(70, YES, @[cg1, cg2], 82.0, &state, &target);
    assert(d == BMCycleDecisionActivate && target == cg2);

    // 9. Candidate CG filter excludes non-layer-0, tiny, and transparent windows.
    NSArray *rawCG = @[
        @{(__bridge id)kCGWindowOwnerPID: @88, (__bridge id)kCGWindowNumber: @501,
          (__bridge id)kCGWindowLayer: @0, (__bridge id)kCGWindowAlpha: @1.0,
          (__bridge id)kCGWindowBounds: @{@"Width": @800, @"Height": @600}},
        @{(__bridge id)kCGWindowOwnerPID: @88, (__bridge id)kCGWindowNumber: @502,
          (__bridge id)kCGWindowLayer: @0, (__bridge id)kCGWindowAlpha: @0.0,
          (__bridge id)kCGWindowBounds: @{@"Width": @1920, @"Height": @32}},
        @{(__bridge id)kCGWindowOwnerPID: @88, (__bridge id)kCGWindowNumber: @503,
          (__bridge id)kCGWindowLayer: @3, (__bridge id)kCGWindowAlpha: @1.0,
          (__bridge id)kCGWindowBounds: @{@"Width": @400, @"Height": @300}},
        @{(__bridge id)kCGWindowOwnerPID: @88, (__bridge id)kCGWindowNumber: @504,
          (__bridge id)kCGWindowLayer: @0, (__bridge id)kCGWindowAlpha: @1.0,
          (__bridge id)kCGWindowBounds: @{@"Width": @50, @"Height": @50}},
    ];
    NSDictionary *grouped = BMCandidateCGWindowsByPID(rawCG, [NSSet setWithObject:@88]);
    assert([grouped[@88] count] == 1);
    assert([grouped[@88][0][(__bridge id)kCGWindowNumber] unsignedIntValue] == 501);

    // 10. Ordered-out windows (e.g. closed WeChat window still assigned to Space 1) must be excluded.
    BMLoadSkyLight();
    BMSLSMainConnectionIDFn savedConn = bmSLSMainConnectionID;
    BMSLSCopySpacesForWindowsFn savedSpaces = bmSLSCopySpacesForWindows;
    BMSLSWindowIsOrderedInFn savedOrdered = bmSLSWindowIsOrderedIn;
    bmSLSMainConnectionID = mockMainConnection;
    bmSLSCopySpacesForWindows = mockCopySpacesForWindows;
    bmSLSWindowIsOrderedIn = mockWindowIsOrderedIn;
    assert(!BMWindowIsOrderedInSpace(701)); // in Space 1, but ordered out (closed)
    assert(BMWindowIsOrderedInSpace(702));  // in Space 1 and ordered in (visible / other Space)
    assert(!BMWindowIsOrderedInSpace(703)); // ordered in, but no Space
    bmSLSMainConnectionID = savedConn;
    bmSLSCopySpacesForWindows = savedSpaces;
    bmSLSWindowIsOrderedIn = savedOrdered;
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

        testLauncherWindowCycling();
        puts("Window ordering tests passed");
    }
}
