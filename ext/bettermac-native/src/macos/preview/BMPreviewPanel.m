#import "BMPreview.h"
#import <QuartzCore/CALayer.h>

static const CGFloat BMInset = 7;
static const CGFloat BMGap = 4;
static const CGFloat BMImageInset = 6;
static const CGFloat BMCaptionHeight = 28;
static const CGFloat BMPanelCornerRadius = 20;
static const CGFloat BMPreviewCornerRadius = 7;

static NSString *BMMinimizedLabel = @"已最小化";
static NSString *BMUntitledWindowLabel = @"未命名窗口";
static NSString *BMCloseWindowLabel = @"关闭窗口";
static NSString *BMMinimizeWindowLabel = @"最小化";
static NSUInteger BMPreviewStringsGeneration = 0;

static NSString *_Nullable BMCopyUTF8String(const char *_Nullable value) {
    if (!value || value[0] == '\0') return nil;
    NSString *text = [NSString stringWithUTF8String:value];
    return text.length ? [text copy] : nil;
}

void BMSetPreviewStrings(const char *_Nullable minimized,
                         const char *_Nullable untitled,
                         const char *_Nullable closeLabel,
                         const char *_Nullable minimizeLabel) {
    NSString *nextMinimized = BMCopyUTF8String(minimized);
    NSString *nextUntitled = BMCopyUTF8String(untitled);
    NSString *nextClose = BMCopyUTF8String(closeLabel);
    NSString *nextMinimize = BMCopyUTF8String(minimizeLabel);
    void (^apply)(void) = ^{
        if (nextMinimized) BMMinimizedLabel = nextMinimized;
        if (nextUntitled) BMUntitledWindowLabel = nextUntitled;
        if (nextClose) BMCloseWindowLabel = nextClose;
        if (nextMinimize) BMMinimizeWindowLabel = nextMinimize;
        ++BMPreviewStringsGeneration;
    };
    if (NSThread.isMainThread) {
        apply();
    } else {
        dispatch_async(dispatch_get_main_queue(), apply);
    }
}

static BOOL BMIsDarkAppearance(NSAppearance *appearance) {
    NSAppearanceName match = [appearance bestMatchFromAppearancesWithNames:@[
        NSAppearanceNameAqua,
        NSAppearanceNameDarkAqua,
    ]];
    return [match isEqualToString:NSAppearanceNameDarkAqua];
}

// Fetching NSRunningApplication.icon can synchronously visit Launch Services.
// Share one icon per running app across all its windows and both presentations.
static NSImage *BMAppIcon(NSRunningApplication *app) {
    if (!app) return nil;
    NSString *identifier = app.bundleIdentifier;
    if (!identifier.length) return app.icon;
    static NSCache<NSString *, NSImage *> *icons;
    if (!icons) {
        icons = [NSCache new];
        icons.countLimit = 32;
    }
    NSImage *icon = [icons objectForKey:identifier];
    if (!icon) {
        icon = app.icon;
        if (icon) [icons setObject:icon forKey:identifier];
    }
    return icon;
}

static NSImage *BMControlSymbol(BOOL close, NSString *label) {
    if (@available(macOS 12.0, *)) {
        static NSImage *closeImage;
        static NSImage *minimizeImage;
        static dispatch_once_t once;
        dispatch_once(&once, ^{
            NSImageSymbolConfiguration *size =
                [NSImageSymbolConfiguration configurationWithPointSize:13 weight:NSFontWeightSemibold];
            NSImageSymbolConfiguration *closePalette = [NSImageSymbolConfiguration configurationWithPaletteColors:@[
                [NSColor colorWithSRGBRed:0.35 green:0.04 blue:0.03 alpha:0.80],
                [NSColor colorWithSRGBRed:1.00 green:0.37 blue:0.34 alpha:1.00],
            ]];
            NSImageSymbolConfiguration *minPalette = [NSImageSymbolConfiguration configurationWithPaletteColors:@[
                [NSColor colorWithSRGBRed:0.42 green:0.26 blue:0.00 alpha:0.80],
                [NSColor colorWithSRGBRed:0.996 green:0.737 blue:0.180 alpha:1.00],
            ]];
            closeImage = [[NSImage imageWithSystemSymbolName:@"xmark.circle.fill"
                                    accessibilityDescription:@"关闭窗口"]
                imageWithSymbolConfiguration:[size configurationByApplyingConfiguration:closePalette]];
            minimizeImage = [[NSImage imageWithSystemSymbolName:@"minus.circle.fill"
                                       accessibilityDescription:@"最小化"]
                imageWithSymbolConfiguration:[size configurationByApplyingConfiguration:minPalette]];
        });
        return close ? closeImage : minimizeImage;
    }
    if (@available(macOS 11.0, *)) {
        return [NSImage imageWithSystemSymbolName:close ? @"xmark.circle.fill" : @"minus.circle.fill"
                         accessibilityDescription:label];
    }
    return nil;
}

typedef struct {
    NSRect frame;
    NSSize tile;
    CGFloat documentHeight;
    NSInteger columns;
} BMPreviewLayout;

static CGFloat BMClamp(CGFloat value, CGFloat low, CGFloat high) {
    return MAX(low, MIN(round(value), high));
}

static BMPreviewLayout BMLayout(NSRect screen, NSRect visible, NSRect icon,
                                NSUInteger count, BOOL thumbnails) {
    if (!count) return (BMPreviewLayout){0};
    // Signed distances favor the edge already reserved by a visible Dock. With
    // auto-hide they reduce to distances from the physical screen edges.
    NSRect work = NSIntersectionRect(screen, visible);
    if (NSIsEmptyRect(work)) work = screen;
    CGFloat left = NSMinX(icon) - NSMinX(work);
    CGFloat right = NSMaxX(work) - NSMaxX(icon);
    CGFloat bottom = NSMinY(icon) - NSMinY(work);
    BOOL dock = !NSIsEmptyRect(icon);
    BOOL side = dock && MIN(left, right) < bottom;
    NSRect area = NSInsetRect(work, 6, 6);
    if (dock) {
        // The magnified icon can extend well past the Dock's reserved inset.
        CGFloat x0 = NSMinX(area), x1 = NSMaxX(area), y0 = NSMinY(area);
        if (!side) y0 = MAX(y0, NSMaxY(icon) + 6);
        else if (left < right) x0 = MAX(x0, NSMaxX(icon) + 6);
        else x1 = MIN(x1, NSMinX(icon) - 6);
        area = NSMakeRect(x0, y0, x1 - x0, NSMaxY(area) - y0);
    }

    CGFloat width = floor(NSWidth(area)) - 2 * BMInset;
    CGFloat height = floor(NSHeight(area)) - 2 * BMInset;
    if (width < 128 || height < (thumbnails ? 92 : 44)) return (BMPreviewLayout){0};
    CGFloat preferredWidth = dock ? (count <= 4 ? 176 : 160) : (count <= 3 ? 220 : count <= 8 ? 200 : 180);
    CGFloat w = MIN(width, thumbnails ? preferredWidth : (dock ? 216 : 244));
    CGFloat h = MIN(height, thumbnails ? round((w - 2 * BMImageInset) * 0.56) + BMCaptionHeight + BMImageInset : 36);
    NSUInteger maxColumns = (NSUInteger)((width + BMGap) / (w + BMGap));
    NSUInteger maxRows = (NSUInteger)((height + BMGap) / (h + BMGap));
    NSUInteger columns;
    if (side || !thumbnails) {
        columns = MIN(MIN(maxColumns, 3), (count + maxRows - 1) / maxRows);
    } else {
        // Keep the Dock popup near its icon, even for apps with many windows.
        NSUInteger preferred = dock ? MIN(count, 4) : (NSUInteger)ceil(sqrt((CGFloat)count * 1.4));
        if (dock) maxColumns = MIN(maxColumns, 4);
        columns = MIN(maxColumns, MAX(preferred, (count + maxRows - 1) / maxRows));
    }
    NSUInteger rows = (count + columns - 1) / columns;
    columns = (count + rows - 1) / rows;
    CGFloat documentHeight = (CGFloat)rows * (h + BMGap) - BMGap;
    CGFloat panelWidth = (CGFloat)columns * (w + BMGap) - BMGap + 2 * BMInset;
    CGFloat viewport = dock ? MIN(height, 3 * h + 2 * BMGap) : height;
    if (!thumbnails) viewport = MIN(height, (dock ? 8 : 12) * (h + BMGap) - BMGap);
    CGFloat panelHeight = MIN(viewport, documentHeight) + 2 * BMInset;
    NSRect anchor = dock ? icon : area;
    CGFloat x = NSMidX(anchor) - panelWidth / 2;
    CGFloat y = NSMidY(anchor) - panelHeight / 2;
    if (side) x = left < right ? NSMinX(area) : NSMaxX(area) - panelWidth;
    else if (dock) y = NSMinY(area);
    x = BMClamp(x, NSMinX(area), NSMaxX(area) - panelWidth);
    y = BMClamp(y, NSMinY(area), NSMaxY(area) - panelHeight);
    return (BMPreviewLayout){NSMakeRect(x, y, panelWidth, panelHeight),
                             NSMakeSize(w, h), documentHeight, (NSInteger)columns};
}

@interface BMPreviewGrid : NSView
@end

@implementation BMPreviewGrid
- (BOOL)isFlipped { return YES; }
@end

@interface BMPreviewButton : NSButton
@end

@implementation BMPreviewButton
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
- (BOOL)needsPanelToBecomeKey { return NO; }
// Keep synchronous NSControl tracking inside NSGlassEffectView on macOS 26+.
- (void)mouseDown:(NSEvent *)event { [super mouseDown:event]; }
@end

@interface BMPreviewHostView : NSView
@property(nonatomic, copy) void (^onAppearanceChanged)(void);
@end

@implementation BMPreviewHostView
- (void)viewDidChangeEffectiveAppearance {
    [super viewDidChangeEffectiveAppearance];
    if (self.onAppearanceChanged) self.onAppearanceChanged();
}
@end

@interface BMPreviewTile : NSView
@property(nonatomic, strong, readonly) BMWindow *item;
@property(nonatomic) BOOL selected;
@property(nonatomic) BOOL hovered;
@property(nonatomic, readonly) BOOL hasThumbnails;
@property(nonatomic, readonly) BOOL minimized;
- (instancetype)initWithFrame:(NSRect)frame item:(BMWindow *)item thumbnails:(BOOL)thumbnails;
- (void)bindWindow:(BMWindow *)window;
- (void)setThumbnail:(NSImage *)image;
- (void)applyAppearance;
@end

@implementation BMPreviewTile {
    BMPreviewButton *_activate, *_close, *_minimize;
    NSImageView *_preview, *_placeholder, *_badge;
    NSView *_indicator;
    NSTextField *_caption;
    CGFloat _captionWidth;
    NSRect _previewBox;
    NSRect _controlsFrame;
}

- (BMPreviewButton *)button:(BMWindowAction)action frame:(NSRect)frame label:(NSString *)label {
    BMPreviewButton *button = [[BMPreviewButton alloc] initWithFrame:frame];
    button.title = @"";
    button.bordered = NO;
    button.refusesFirstResponder = YES;
    button.target = self;
    button.action = @selector(clicked:);
    button.tag = action;
    button.accessibilityLabel = label;
    if (action == BMWindowActivate) {
        button.transparent = YES;
    } else {
        BOOL close = action == BMWindowClose;
        button.hidden = YES;
        button.font = [NSFont systemFontOfSize:12 weight:NSFontWeightMedium];
        button.image = BMControlSymbol(close, label);
        if (button.image) {
            button.imagePosition = NSImageOnly;
            if (@available(macOS 12.0, *)) {
                button.contentTintColor = nil;
            } else {
                button.contentTintColor = close ? NSColor.systemRedColor : NSColor.systemYellowColor;
            }
        } else {
            button.contentTintColor = close ? NSColor.systemRedColor : NSColor.systemYellowColor;
            button.title = close ? @"×" : @"−";
        }
        if (_preview) {
            button.wantsLayer = YES;
            button.layer.shadowColor = NSColor.blackColor.CGColor;
            button.layer.shadowOpacity = 0.22;
            button.layer.shadowRadius = 1.5;
            button.layer.shadowOffset = CGSizeMake(0, -0.5);
        }
    }
    [self addSubview:button];
    return button;
}

- (void)clicked:(BMPreviewButton *)sender {
    BMPreviewPanel *panel = (BMPreviewPanel *)self.window;
    if (panel.onAction) panel.onAction(_item, sender.tag);
}

- (instancetype)initWithFrame:(NSRect)frame item:(BMWindow *)item thumbnails:(BOOL)thumbnails {
    if (!(self = [super initWithFrame:frame])) return nil;
    _minimized = item.minimized;
    CGFloat width = NSWidth(frame), midY = thumbnails ? BMCaptionHeight / 2 : NSHeight(frame) / 2;
    if (thumbnails) {
        _previewBox = NSMakeRect(BMImageInset, BMCaptionHeight, width - 2 * BMImageInset,
                                 NSHeight(frame) - BMCaptionHeight - BMImageInset);
        _preview = [[NSImageView alloc] initWithFrame:_previewBox];
        _preview.imageScaling = NSImageScaleProportionallyUpOrDown;
        _preview.wantsLayer = YES;
        _preview.layer.cornerRadius = BMPreviewCornerRadius;
        _preview.layer.cornerCurve = kCACornerCurveContinuous;
        _preview.layer.masksToBounds = YES;
        _preview.alphaValue = item.minimized ? 0.68 : 1;
        [self addSubview:_preview];
        _placeholder = [[NSImageView alloc] initWithFrame:
            NSMakeRect(NSMidX(_previewBox) - 16, NSMidY(_previewBox) - 16, 32, 32)];
        _placeholder.alphaValue = 0.72;
        [self addSubview:_placeholder];
    }

    CGFloat iconSize = thumbnails ? 16 : 22;
    _badge = [[NSImageView alloc] initWithFrame:
        NSMakeRect(8, midY - iconSize / 2, iconSize, iconSize)];
    [self addSubview:_badge];
    CGFloat end = width - 8;
    if (item.minimized) {
        NSTextField *state = [NSTextField labelWithString:BMMinimizedLabel];
        state.font = [NSFont systemFontOfSize:10 weight:NSFontWeightMedium];
        state.textColor = NSColor.secondaryLabelColor;
        [state sizeToFit];
        end -= NSWidth(state.frame);
        [state setFrameOrigin:NSMakePoint(end, floor(midY - NSHeight(state.frame) / 2))];
        [self addSubview:state];
        end -= 6;
    }
    NSTextField *caption = [NSTextField labelWithString:@""];
    caption.font = [NSFont systemFontOfSize:12 weight:NSFontWeightMedium];
    caption.textColor = item.minimized ? NSColor.secondaryLabelColor : NSColor.labelColor;
    caption.lineBreakMode = NSLineBreakByTruncatingMiddle;
    caption.maximumNumberOfLines = 1;
    CGFloat start = NSMaxX(_badge.frame) + 5;
    caption.frame = NSMakeRect(start, midY - 9, MAX(0, end - start), 18);
    _caption = caption;
    _captionWidth = NSWidth(caption.frame);
    [self addSubview:caption];

    _activate = [self button:BMWindowActivate frame:self.bounds label:@""];
    CGFloat controlsWidth = item.minimized ? 24 : 48;
    if (thumbnails) [self layoutPreview];
    else _controlsFrame = NSMakeRect(end - controlsWidth + 2, midY - 12, controlsWidth, 24);
    [self bindWindow:item];
    return self;
}

- (void)layoutPreview {
    if (!_preview) return;
    NSRect frame = _previewBox;
    NSSize imageSize = _preview.image.size;
    if (imageSize.width > 0 && imageSize.height > 0 &&
        NSWidth(_previewBox) > 0 && NSHeight(_previewBox) > 0) {
        CGFloat scale = MIN(NSWidth(_previewBox) / imageSize.width,
                            NSHeight(_previewBox) / imageSize.height);
        CGFloat w = MAX(1, round(imageSize.width * scale));
        CGFloat h = MAX(1, round(imageSize.height * scale));
        frame = NSMakeRect(round(NSMidX(_previewBox) - w / 2),
                           round(NSMidY(_previewBox) - h / 2),
                           w, h);
    }
    if (!NSEqualRects(_preview.frame, frame)) _preview.frame = frame;
    CGFloat controlsWidth = _minimized ? 24 : 48;
    CGFloat x = NSMinX(frame) + 4;
    CGFloat maxX = NSMaxX(_previewBox) - controlsWidth;
    if (x > maxX) x = MAX(NSMinX(_previewBox), maxX);
    CGFloat y = NSMaxY(frame) - 28;
    if (y < NSMinY(_previewBox)) y = NSMinY(_previewBox);
    _controlsFrame = NSMakeRect(x, y, controlsWidth, 24);
    if (_close) {
        NSRect control = _controlsFrame;
        control.size.width = 24;
        _close.frame = control;
        if (_minimize) {
            control.origin.x += 24;
            _minimize.frame = control;
        }
    }
}

- (void)bindWindow:(BMWindow *)window {
    _item = window;
    NSString *title = window.title.length ? window.title : window.app.localizedName;
    if (!title.length) title = window ? BMUntitledWindowLabel : @"";
    _caption.stringValue = title;
    _activate.accessibilityLabel = title;
    if (window) {
        if (_preview && !_minimized) {
            CGFloat width = MIN(_captionWidth, ceil(_caption.intrinsicContentSize.width) + 4);
            CGFloat inset = floor((_captionWidth - width) / 2);
            [_badge setFrameOrigin:NSMakePoint(8 + inset, NSMinY(_badge.frame))];
            _caption.frame = NSMakeRect(NSMaxX(_badge.frame) + 5, NSMinY(_caption.frame), _captionWidth - inset, 18);
        }
        NSImage *icon = BMAppIcon(window.app);
        if (_badge.image != icon) {
            _badge.image = icon;
            _placeholder.image = icon;
        }
    }
    if (_preview) [self setThumbnail:window.initialThumbnail];
}

- (BOOL)hasThumbnails {
    return _preview != nil;
}

- (void)setThumbnail:(NSImage *)image {
    if (_preview.image == image) return;
    _preview.image = image;
    _placeholder.hidden = image != nil;
    [self layoutPreview];
}

- (void)viewDidMoveToWindow {
    [super viewDidMoveToWindow];
    if (self.window) [self applyAppearance];
}

- (void)viewDidChangeEffectiveAppearance {
    [super viewDidChangeEffectiveAppearance];
    [self applyAppearance];
}

- (void)applyAppearance {
    BOOL focused = _selected || _hovered;
    // Frame the entire keyboard target so the highlight stays in place when
    // a screenshot arrives. Dock hover keeps the small caption marker.
    if (focused && !_indicator) {
        _indicator = [[NSView alloc] initWithFrame:self.bounds];
        _indicator.wantsLayer = YES;
        _indicator.layer.cornerCurve = kCACornerCurveContinuous;
        [self addSubview:_indicator positioned:NSWindowBelow relativeTo:nil];
    }
    _indicator.hidden = !focused;
    if (focused) {
        [self.effectiveAppearance performAsCurrentDrawingAppearance:^{
            CALayer *layer = self->_indicator.layer;
            NSColor *ink = NSColor.labelColor;
            if (self->_selected) {
                BOOL contrast = NSWorkspace.sharedWorkspace.accessibilityDisplayShouldIncreaseContrast;
                BOOL dark = BMIsDarkAppearance(self.effectiveAppearance);
                self->_indicator.frame = self.bounds;
                layer.cornerRadius = BMPanelCornerRadius - BMInset;
                layer.borderWidth = contrast ? 3 : 2;
                layer.borderColor = [ink colorWithAlphaComponent:contrast ? 1 : dark ? 0.82 : 0.65].CGColor;
                layer.backgroundColor = [ink colorWithAlphaComponent:dark ? 0.14 : 0.09].CGColor;
            } else {
                self->_indicator.frame = self->_preview ? NSMakeRect(NSMidX(self.bounds) - 18, 0, 36, 3)
                                                       : NSMakeRect(2, NSMidY(self.bounds) - 9, 3, 18);
                layer.cornerRadius = 1.5;
                layer.borderWidth = 0;
                layer.backgroundColor = ink.CGColor;
            }
        }];
    }
    _caption.textColor = (_minimized && !focused) ? NSColor.secondaryLabelColor : NSColor.labelColor;
}

- (void)updateHighlight {
    [self applyAppearance];
    _close.hidden = _minimize.hidden = !_hovered;
    _activate.accessibilitySelected = _selected;
}

- (void)setSelected:(BOOL)selected {
    if (_selected == selected) return;
    _selected = selected;
    [self updateHighlight];
}

- (void)setHovered:(BOOL)hovered {
    if (_hovered == hovered) return;
    _hovered = hovered;
    // Most keyboard sessions never use these controls. Materialize them only
    // for the thumbnail actually under the pointer.
    if (hovered && !_close) {
        NSRect control = _controlsFrame;
        control.size.width = 24;
        _close = [self button:BMWindowClose frame:control label:BMCloseWindowLabel];
        if (!_minimized) {
            control.origin.x += 24;
            _minimize = [self button:BMWindowMinimize frame:control label:BMMinimizeWindowLabel];
        }
    }
    if (!_preview) {
        CGFloat controls = _minimize ? 48 : 24;
        [_caption setFrameSize:NSMakeSize(MAX(0, _captionWidth - (hovered ? controls : 0)), NSHeight(_caption.frame))];
    }
    [self updateHighlight];
}
@end

@implementation BMPreviewPanel {
    BMPreviewHostView *_host;
    NSVisualEffectView *_fallbackGlass;
    NSScrollView *_scroll;
    NSArray<BMPreviewTile *> *_tiles;
    BMPreviewTile *_selection;
    BMPreviewTile *_hover;
    NSPoint _lastPointer;
    NSRect _lastVisibleRect;
    NSUInteger _stringsGeneration;
    BOOL _dockMode;
    BOOL _suppressViewportNotifications;
}

- (instancetype)init {
    if (!(self = [super initWithContentRect:NSMakeRect(0, 0, 1, 1)
        styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
        backing:NSBackingStoreBuffered defer:NO])) return nil;
    self.releasedWhenClosed = NO;
    self.hidesOnDeactivate = NO;
    self.becomesKeyOnlyIfNeeded = YES;
    self.ignoresMouseEvents = NO;
    self.acceptsMouseMovedEvents = YES;
    self.movable = NO;
    self.opaque = NO;
    self.backgroundColor = NSColor.clearColor;
    self.hasShadow = YES;
    self.animationBehavior = NSWindowAnimationBehaviorNone;
    self.level = NSStatusWindowLevel;
    self.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
        NSWindowCollectionBehaviorFullScreenAuxiliary | NSWindowCollectionBehaviorTransient |
        NSWindowCollectionBehaviorIgnoresCycle;

    _host = [[BMPreviewHostView alloc] initWithFrame:self.contentView.bounds];
    _host.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    __weak typeof(self) weakSelf = self;
    _host.onAppearanceChanged = ^{
        [weakSelf updateAppearance];
    };

    BOOL hasLiquidGlass = NO;
#if defined(__MAC_26_0) && __MAC_OS_X_VERSION_MAX_ALLOWED >= __MAC_26_0
    if (@available(macOS 26.0, *)) {
        NSGlassEffectView *glass = [[NSGlassEffectView alloc] initWithFrame:self.contentView.bounds];
        glass.style = NSGlassEffectViewStyleRegular;
        glass.cornerRadius = BMPanelCornerRadius;
        glass.tintColor = nil;
        glass.contentView = _host;
        self.contentView = glass;
        hasLiquidGlass = YES;
    }
#endif
    if (!hasLiquidGlass) {
        NSVisualEffectView *glass = [[NSVisualEffectView alloc] initWithFrame:self.contentView.bounds];
        glass.material = NSVisualEffectMaterialHUDWindow;
        glass.blendingMode = NSVisualEffectBlendingModeBehindWindow;
        glass.state = NSVisualEffectStateActive;
        glass.wantsLayer = YES;
        glass.layer.cornerRadius = BMPanelCornerRadius;
        glass.layer.cornerCurve = kCACornerCurveContinuous;
        glass.layer.masksToBounds = YES;
        glass.layer.borderWidth = 0.5;
        [glass addSubview:_host];
        self.contentView = glass;
        _fallbackGlass = glass;
        [self updateAppearance];
    }

    _scroll = [[NSScrollView alloc] initWithFrame:NSZeroRect];
    _scroll.drawsBackground = NO;
    _scroll.borderType = NSNoBorder;
    _scroll.horizontalScrollElasticity = NSScrollElasticityNone;
    _scroll.verticalScrollElasticity = NSScrollElasticityNone;
    _scroll.contentView.postsBoundsChangedNotifications = YES;
    [NSNotificationCenter.defaultCenter addObserver:self
                                           selector:@selector(viewportBoundsChanged:)
                                               name:NSViewBoundsDidChangeNotification
                                             object:_scroll.contentView];
    [_host addSubview:_scroll];
    // The switcher never becomes key, even when the user holds Command.
    [_scroll addTrackingArea:[[NSTrackingArea alloc] initWithRect:NSZeroRect
        options:NSTrackingActiveAlways | NSTrackingInVisibleRect | NSTrackingMouseMoved | NSTrackingMouseEnteredAndExited
        owner:self userInfo:nil]];
    _suppressViewportNotifications = YES;
    return self;
}

- (void)dealloc {
    [NSNotificationCenter.defaultCenter removeObserver:self];
}

- (BOOL)canBecomeKeyWindow { return NO; }
- (BOOL)canBecomeMainWindow { return NO; }

- (void)updateAppearance {
    if (_fallbackGlass) {
        [self.effectiveAppearance performAsCurrentDrawingAppearance:^{
            BOOL dark = BMIsDarkAppearance(self.effectiveAppearance);
            BOOL highContrast = NSWorkspace.sharedWorkspace.accessibilityDisplayShouldIncreaseContrast;
            self->_fallbackGlass.layer.borderColor =
                [NSColor colorWithWhite:dark ? 1 : 0
                                  alpha:dark ? (highContrast ? 0.28 : 0.16) : (highContrast ? 0.20 : 0.10)].CGColor;
        }];
    }
    for (BMPreviewTile *tile in _tiles) [tile applyAppearance];
}

- (NSRect)currentVisibleRect {
    NSView *grid = _scroll.documentView;
    if (!grid || !_tiles.firstObject.item) return NSZeroRect;
    NSRect visible = grid.visibleRect;
    return NSIsEmptyRect(visible) ? _scroll.documentVisibleRect : visible;
}

- (NSArray<BMWindow *> *)visibleWindows {
    NSRect visible = [self currentVisibleRect];
    if (NSIsEmptyRect(visible)) return @[];
    NSMutableArray<BMWindow *> *result = [NSMutableArray arrayWithCapacity:_tiles.count];
    for (BMPreviewTile *tile in _tiles) {
        if (NSIntersectsRect(tile.frame, visible)) [result addObject:tile.item];
    }
    return [result copy];
}

- (void)viewportBoundsChanged:(NSNotification *)notification {
    (void)notification;
    if (_suppressViewportNotifications || !_tiles.count || !_scroll.documentView) return;
    NSRect visible = [self currentVisibleRect];
    if (NSIsEmptyRect(visible) || NSEqualRects(visible, _lastVisibleRect)) return;
    _lastVisibleRect = visible;
    void (^callback)(void) = self.onViewportChanged;
    if (callback) callback();
}

- (void)setHoveredTile:(BMPreviewTile *)tile {
    if (_hover == tile) return;
    _hover.hovered = NO;
    _hover = tile;
    tile.hovered = YES;
}

- (void)clearWindows {
    _suppressViewportNotifications = YES;
    _lastVisibleRect = NSZeroRect;
    [self setHoveredTile:nil];
    _selection.selected = NO;
    _selection = nil;
}

- (void)orderOut:(id)sender {
    [super orderOut:sender];
    [self clearWindows];
    // Keep one bounded grid of controls and app icons. Drop the identities,
    // titles and screenshots immediately when it leaves the screen.
    if (_tiles.count > 64) {
        _tiles = nil;
        _scroll.documentView = nil;
    } else {
        for (BMPreviewTile *tile in _tiles) [tile bindWindow:nil];
    }
}

- (void)presentWindows:(NSArray<BMWindow *> *)windows selected:(NSInteger)index
                 screen:(NSScreen *)screen dockIcon:(NSRect)icon thumbnails:(BOOL)thumbnails {
    BMPreviewLayout layout = BMLayout(screen.frame, screen.visibleFrame, icon, windows.count, thumbnails);
    if (!layout.columns) { [self orderOut:nil]; return; }
    [self clearWindows];
    _dockMode = !NSIsEmptyRect(icon);
    BOOL reuse = _tiles.count == windows.count && _columns == layout.columns &&
                 _tiles.firstObject.hasThumbnails == thumbnails &&
                 _stringsGeneration == BMPreviewStringsGeneration &&
                 NSEqualSizes(self.frame.size, layout.frame.size);
    _stringsGeneration = BMPreviewStringsGeneration;
    _columns = layout.columns;
    BOOL resized = !NSEqualSizes(self.frame.size, layout.frame.size);
    if (!NSEqualRects(self.frame, layout.frame)) [self setFrame:layout.frame display:NO];
    _host.frame = self.contentView.bounds;
    _scroll.frame = NSInsetRect(_host.bounds, 0, BMInset);
    _scroll.hasVerticalScroller = layout.documentHeight > NSHeight(_scroll.frame);
    _scroll.scrollerStyle = NSScrollerStyleOverlay;
    CGFloat width = _scroll.contentSize.width;
    NSView *grid = reuse ? _scroll.documentView : [[BMPreviewGrid alloc] initWithFrame:NSMakeRect(0, 0, width, layout.documentHeight)];
    NSUInteger columns = (NSUInteger)_columns;
    CGFloat w = (width - 2 * BMInset + BMGap) / (CGFloat)columns - BMGap;
    CGFloat h = layout.tile.height;
    NSMutableArray *tiles = [NSMutableArray arrayWithCapacity:windows.count];
    for (NSUInteger i = 0; i < windows.count; i++) {
        if (reuse && _tiles[i].minimized == windows[i].minimized) {
            [_tiles[i] bindWindow:windows[i]];
            [tiles addObject:_tiles[i]];
            continue;
        }
        if (reuse) [_tiles[i] removeFromSuperview];
        NSRect frame = NSMakeRect(BMInset + (CGFloat)(i % columns) * (w + BMGap),
                                  (CGFloat)(i / columns) * (h + BMGap), w, h);
        BMPreviewTile *tile = [[BMPreviewTile alloc] initWithFrame:frame item:windows[i] thumbnails:thumbnails];
        [tiles addObject:tile];
        [grid addSubview:tile];
    }
    _tiles = tiles;
    if (!reuse) _scroll.documentView = grid;
    [grid scrollPoint:NSZeroPoint];
    [self selectIndex:index];
    [self.contentView layoutSubtreeIfNeeded];
    if (resized) [self invalidateShadow];
    if (!self.visible) [self orderFrontRegardless];
    _lastVisibleRect = [self currentVisibleRect];
    _suppressViewportNotifications = NO;
}

- (void)selectIndex:(NSInteger)index {
    // Opening the panel and scrolling the selection underneath a resting mouse
    // must not count as pointing at another window.
    _lastPointer = [self convertPointFromScreen:NSEvent.mouseLocation];
    [self setHoveredTile:nil];
    _selection.selected = NO;
    _selection = index >= 0 && index < (NSInteger)_tiles.count ? _tiles[(NSUInteger)index] : nil;
    _selection.selected = YES;
    [_selection scrollRectToVisible:_selection.bounds];
}

- (void)mouseExited:(NSEvent *)event {
    [self setHoveredTile:nil];
}

- (void)mouseMoved:(NSEvent *)event {
    if (_suppressViewportNotifications) return;
    NSPoint point = event.locationInWindow;
    if (NSEqualPoints(point, _lastPointer)) return;
    _lastPointer = point;
    NSView *grid = _scroll.documentView;
    NSPoint local = [grid convertPoint:point fromView:nil];
    BMPreviewTile *tile = nil;
    if (grid && NSPointInRect(local, grid.visibleRect)) {
        for (BMPreviewTile *candidate in _tiles) {
            if (NSPointInRect(local, candidate.frame)) { tile = candidate; break; }
        }
    }
    if (_hover == tile) return;
    BOOL select = !_dockMode && tile && tile != _selection;
    if (select) {
        _selection.selected = NO;
        _selection = tile;
        _selection.selected = YES;
    }
    [self setHoveredTile:tile];
    if (select && self.onHover) self.onHover([_tiles indexOfObjectIdenticalTo:tile]);
}

- (void)setThumbnail:(NSImage *)image forWindow:(BMWindow *)window {
    for (BMPreviewTile *tile in _tiles) {
        if (tile.item != window) continue;
        [tile setThumbnail:image];
        return;
    }
}
@end
