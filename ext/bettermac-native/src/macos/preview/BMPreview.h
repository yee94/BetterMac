#pragma once
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>

NS_ASSUME_NONNULL_BEGIN

typedef NS_ENUM(NSInteger, BMWindowAction) {
    BMWindowActivate, BMWindowMinimize, BMWindowClose
};

typedef NS_ENUM(int32_t, BMAppToggleResult) {
    BMAppToggleNotRunning = 0,
    BMAppToggleBackground = 1,
    BMAppToggleRestored = 2,
    BMAppToggleKept = 3,
    BMAppToggleSwitched = 4,
};

// Window objects represent one snapshot. Keep the AX handle private to the index.
@interface BMWindow : NSObject
@property(nonatomic) pid_t pid;
@property(nonatomic) CGWindowID windowID; // zero when no reliable capture match exists
@property(nonatomic, copy) NSString *title;
@property(nonatomic, strong) NSRunningApplication *app;
@property(nonatomic) BOOL minimized;
@property(nonatomic) BOOL focused;
// Supplied by the in-memory cache before the panel is ordered on screen.
@property(nonatomic, weak, nullable) NSImage *initialThumbnail;
@end

// Called on main. Query and action completions are asynchronous on main.
void BMConfigureWindowTracking(bool enabled, NSSet<NSString *> *excluded);
void BMQueryWindows(pid_t onlyPID, NSSet<NSString *> *excluded,
                    void (^completion)(NSArray<BMWindow *> *windows));
void BMPerformWindowAction(BMWindow *window, BMWindowAction action, void (^completion)(void));
// Called off the main thread by quick-launcher bindings to focus or cycle an app's windows.
BMAppToggleResult BMToggleAppWindows(pid_t pid);

// One nonactivating panel shared by the keyboard switcher and Dock previews.
// All coordinates are AppKit screen coordinates. NSZeroRect means keyboard mode.
@interface BMPreviewPanel : NSPanel
@property(nonatomic, copy, nullable) void (^onAction)(BMWindow *, BMWindowAction);
@property(nonatomic, copy, nullable) void (^onHover)(NSInteger index);
@property(nonatomic, copy, nullable) void (^onViewportChanged)(void);
@property(nonatomic, readonly) NSArray<BMWindow *> *visibleWindows;
@property(nonatomic, readonly) NSInteger columns;
- (instancetype)init;
- (void)presentWindows:(NSArray<BMWindow *> *)windows selected:(NSInteger)index
                 screen:(NSScreen *)screen dockIcon:(NSRect)icon thumbnails:(BOOL)thumbnails;
- (void)selectIndex:(NSInteger)index;
- (void)setThumbnail:(NSImage *)image forWindow:(BMWindow *)window;
@end

// These helpers run on main. The panel owns neither of them.
@interface BMThumbnails : NSObject
- (void)prepareWindows:(NSArray<BMWindow *> *)windows;
- (void)load:(NSArray<BMWindow *> *)windows first:(NSInteger)index into:(BMPreviewPanel *)panel;
- (void)viewportChanged;
- (void)cancel;
- (void)clear;
@end

@interface BMDock : NSObject
@property(nonatomic, weak) BMPreviewPanel *panel;
@property(nonatomic, copy) void (^onChange)(pid_t pid, NSRect icon);
- (void)pointerMoved;
- (void)cancel;
@end

// Event tap entry points. Never wait for AX or the main queue here.
void BMConfigurePreview(bool keyboard, bool dock, const uint8_t *excluded, size_t length);
void BMPreviewKey(uint16_t key, bool reverse);
void BMPreviewFinish(bool commit);
void BMPreviewPointer(CGEventType type, double x, double y);
void BMSetPreviewStrings(const char *_Nullable minimized,
                         const char *_Nullable untitled,
                         const char *_Nullable closeLabel,
                         const char *_Nullable minimizeLabel);

NS_ASSUME_NONNULL_END
