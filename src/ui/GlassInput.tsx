import { nativeComponent, platform } from "nsh";
import { Input } from "nsh/base";

const AppKitInput = nativeComponent<
  { content: string; hint: string; title: string },
  { edit: string }
>("bettermac.input", { props: ["content", "hint", "title"], events: ["edit"] });

export function GlassInput(props: {
  value: string;
  placeholder: string;
  flex: number;
  onChange: (value: string) => void;
}) {
  if (platform.os === "macos") {
    return (
      <AppKitInput
        content={props.value}
        hint={props.placeholder}
        title={props.placeholder}
        style={{ flex: props.flex, height: 34 }}
        onEdit={(text) => props.onChange(text)}
      />
    );
  }
  return (
    <Input value={props.value} placeholder={props.placeholder} style={{ flex: props.flex, height: 34 }}
      onChange={(e) => props.onChange(e.value)} />
  );
}
