use std::rc::Rc;

use nsh_core::JsonValue;
use nsh_platform_macos::{
    ComponentContext, Components, NativeComponent,
    objc2_foundation::{NSNotification, NSObject, NSObjectProtocol, NSString},
};
use objc2::{
    DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send,
    rc::Retained,
    runtime::{ProtocolObject, Sel},
    sel,
};
use objc2_app_kit::{
    NSAccessibility, NSBezelStyle, NSButton, NSCellImagePosition, NSColor, NSControl,
    NSControlBorderShape, NSControlSize, NSControlTextEditingDelegate, NSImage, NSPopUpButton,
    NSSegmentDistribution, NSSegmentSwitchTracking, NSSegmentedControl, NSSlider, NSSwitch,
    NSTextField, NSTextFieldBezelStyle, NSTextFieldDelegate, NSView,
};

define_class!(
    // SAFETY: this target only receives AppKit actions on the main thread.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "BetterMacControlTarget"]
    #[ivars = ComponentContext]
    struct Target;

    unsafe impl NSObjectProtocol for Target {}
    unsafe impl NSTextFieldDelegate for Target {}
    unsafe impl NSControlTextEditingDelegate for Target {
        #[unsafe(method(controlTextDidChange:))]
        fn control_text_did_change(&self, notification: &NSNotification) {
            if let Some(field) = notification.object().and_then(|obj| obj.downcast::<NSTextField>().ok()) {
                self.ivars().emit("edit", field.stringValue().to_string().into());
            }
        }
    }

    impl Target {
        #[unsafe(method(toggle:))]
        fn toggle(&self, sender: &NSSwitch) {
            self.ivars().emit("toggle", (sender.state() == 1).into());
        }

        #[unsafe(method(selectOption:))]
        fn select_option(&self, sender: &NSSegmentedControl) {
            self.ivars().emit("selectOption", sender.selectedSegment().into());
        }

        #[unsafe(method(choose:))]
        fn choose(&self, sender: &NSPopUpButton) {
            self.ivars().emit("selectOption", sender.indexOfSelectedItem().into());
        }

        #[unsafe(method(slide:))]
        fn slide(&self, sender: &NSSlider) {
            let step = sender.doubleValue().round();
            sender.setDoubleValue(step);
            self.ivars().emit("slide", step.into());
        }

        #[unsafe(method(activate:))]
        fn activate(&self, _sender: &NSButton) {
            self.ivars().emit("activate", JsonValue::Null);
        }
    }
);

struct Control {
    view: Retained<NSControl>,
    // NSControl.target is weak.
    target: Retained<Target>,
}

impl NativeComponent for Control {
    fn view(&self) -> Retained<NSView> {
        Retained::into_super(self.view.clone())
    }

    fn set_prop(&mut self, name: &str, value: Option<&JsonValue>) {
        let value = value.unwrap_or(&JsonValue::Null);
        if name == "inactive" {
            self.view.setEnabled(!value.as_bool().unwrap_or(false));
        } else if name == "title" {
            self.view
                .setAccessibilityLabel(value.as_str().map(NSString::from_str).as_deref());
        } else if let Some(field) = self.view.downcast_ref::<NSTextField>() {
            let text = NSString::from_str(value.as_str().unwrap_or_default());
            match name {
                "hint" => field.setPlaceholderString(Some(&text)),
                // Echoing a keystroke back into the field editor resets the selection and IME.
                "content" if field.stringValue() != text => field.setStringValue(&text),
                _ => {}
            }
        } else if let Some(slider) = self.view.downcast_ref::<NSSlider>() {
            if name == "range" {
                slider.setMaxValue(value["steps"].as_f64().unwrap_or(1.0));
                let step = value["position"].as_f64().unwrap_or(0.0);
                if slider.doubleValue() != step {
                    slider.setDoubleValue(step);
                }
            }
        } else if let Some(menu) = self.view.downcast_ref::<NSPopUpButton>() {
            if name == "selection" {
                let Some(labels) = value["labels"].as_array() else {
                    return;
                };
                let titles = menu.itemTitles();
                if titles.len() != labels.len()
                    || labels.iter().enumerate().any(|(i, label)| {
                        titles.objectAtIndex(i).to_string() != label.as_str().unwrap_or_default()
                    })
                {
                    menu.removeAllItems();
                    for label in labels {
                        menu.addItemWithTitle(&NSString::from_str(
                            label.as_str().unwrap_or_default(),
                        ));
                    }
                }
                let index = value["index"].as_i64().unwrap_or(-1) as isize;
                if (-1..menu.numberOfItems()).contains(&index) {
                    menu.selectItemAtIndex(index);
                }
            }
        } else if let Some(button) = self.view.downcast_ref::<NSButton>() {
            match name {
                "symbol" => {
                    if let Some(symbol) = value.as_str() {
                        let image = NSImage::imageWithSystemSymbolName_accessibilityDescription(
                            &NSString::from_str(symbol),
                            None,
                        );
                        button.setImage(image.as_deref());
                        button.setImagePosition(NSCellImagePosition::ImageOnly);
                    }
                }
                "caption" => {
                    button.setTitle(&NSString::from_str(value.as_str().unwrap_or_default()));
                    let size = button.intrinsicContentSize();
                    self.target
                        .ivars()
                        .set_size(size.width.ceil() as f32 + 8.0, size.height.ceil() as f32);
                }
                "tone" => {
                    let tint = match value.as_str() {
                        Some("primary") => Some(NSColor::controlAccentColor()),
                        Some("danger") => Some(NSColor::systemRedColor()),
                        Some("warning") => Some(NSColor::systemOrangeColor()),
                        _ => None,
                    };
                    button.setBezelColor(tint.as_deref());
                }
                _ => {}
            }
        } else if let Some(toggle) = self.view.downcast_ref::<NSSwitch>() {
            match name {
                "isOn" => {
                    let state = isize::from(value.as_bool().unwrap_or(false));
                    if toggle.state() != state {
                        toggle.setState(state);
                    }
                }
                _ => {}
            }
        } else if let Some(tabs) = self.view.downcast_ref::<NSSegmentedControl>() {
            if name != "selection" {
                return;
            }
            let Some(labels) = value["labels"].as_array() else {
                return;
            };
            if tabs.segmentCount() != labels.len() as isize {
                tabs.setSegmentCount(labels.len() as isize);
            }
            for (index, label) in labels.iter().enumerate() {
                let text = NSString::from_str(label.as_str().unwrap_or_default());
                if tabs.labelForSegment(index as isize).as_deref() != Some(&text) {
                    tabs.setLabel_forSegment(&text, index as isize);
                }
            }
            let index = value["index"].as_i64().unwrap_or(-1) as isize;
            if index != tabs.selectedSegment() && (-1..tabs.segmentCount()).contains(&index) {
                tabs.setSelectedSegment(index);
            }
        }
    }
}

fn glass_button(button: &NSButton) {
    if objc2::available!(macos = 26.0) {
        button.setBezelStyle(NSBezelStyle::Glass);
        button.setBorderShape(NSControlBorderShape::Capsule);
    } else {
        button.setBezelStyle(NSBezelStyle::Push);
    }
}

fn make_control(
    name: &str,
    mtm: MainThreadMarker,
    target: &Target,
) -> (Retained<NSControl>, Option<Sel>) {
    match name {
        "bettermac.input" => {
            let field = NSTextField::textFieldWithString(&NSString::from_str(""), mtm);
            field.setBezelStyle(NSTextFieldBezelStyle::RoundedBezel);
            field.setUsesSingleLineMode(true);
            field.setControlSize(NSControlSize::Large);
            unsafe {
                field.setDelegate(Some(ProtocolObject::from_ref(target)));
            }
            (Retained::into_super(field), None)
        }
        "bettermac.slider" => {
            let slider = NSSlider::new(mtm);
            slider.setContinuous(true);
            slider.setMinValue(0.0);
            slider.setAltIncrementValue(1.0);
            (Retained::into_super(slider), Some(sel!(slide:)))
        }
        "bettermac.select" => {
            let menu = NSPopUpButton::new(mtm);
            menu.setPullsDown(false);
            glass_button(&menu);
            (
                Retained::into_super(Retained::into_super(menu)),
                Some(sel!(choose:)),
            )
        }
        "bettermac.button" => {
            let button = NSButton::new(mtm);
            glass_button(&button);
            (Retained::into_super(button), Some(sel!(activate:)))
        }
        "bettermac.switch" => (
            Retained::into_super(NSSwitch::new(mtm)),
            Some(sel!(toggle:)),
        ),
        "bettermac.segment" => {
            let tabs = NSSegmentedControl::new(mtm);
            // macOS 27 added NSSegmentedControlRoleTabs. The 0.3 bindings predate it.
            if tabs.respondsToSelector(sel!(setRole:)) {
                unsafe {
                    let _: () = msg_send![&*tabs, setRole: 1isize];
                }
            }
            tabs.setTrackingMode(NSSegmentSwitchTracking::SelectOne);
            tabs.setSegmentDistribution(NSSegmentDistribution::FillEqually);
            tabs.setControlSize(NSControlSize::Large);
            (Retained::into_super(tabs), Some(sel!(selectOption:)))
        }
        _ => unreachable!(),
    }
}

pub fn register(components: &Components) {
    let mtm = MainThreadMarker::new().expect("AppKit components register on the main thread");
    for name in [
        "bettermac.switch",
        "bettermac.segment",
        "bettermac.input",
        "bettermac.slider",
        "bettermac.select",
        "bettermac.button",
    ] {
        components.register(
            name,
            Rc::new(move |context| {
                let target = Target::alloc(mtm).set_ivars(context);
                let target: Retained<Target> = unsafe { msg_send![super(target), init] };
                let (view, action) = make_control(name, mtm, &target);
                // SAFETY: each selector above accepts exactly the corresponding sender.
                unsafe {
                    view.setTarget(Some(&target));
                    view.setAction(action);
                }
                Box::new(Control { view, target })
            }),
        );
    }
}
