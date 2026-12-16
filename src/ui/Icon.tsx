import { Image } from "nsh";

export type IconName =
  | "overview"
  | "window"
  | "mouse"
  | "launcher"
  | "general"
  | "check"
  | "close"
  | "shield"
  | "plus"
  | "trash"
  | "play"
  | "chevronRight"
  | "chevronDown"
  | "brand"
  | "folder"
  | "globe"
  | "terminal"
  | "layers"
  | "arrowLeft"
  | "sparkles"
  | "alert"
  | "edit";

const PATHS: Record<IconName, string> = {
  overview:
    '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  window:
    '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M3 9h18"/><path d="M13 12.5l3.5 3.5m0-3.5V16H13"/>',
  mouse:
    '<rect x="6.5" y="3" width="11" height="18" rx="5.5"/><path d="M12 7v3.5"/>',
  launcher:
    '<rect x="3" y="13.5" width="18" height="5.5" rx="2.2"/><path d="M8.5 16.25h7"/><path d="M12 4.5v5.5"/><path d="M9.5 7l2.5-2.5L14.5 7"/>',
  general:
    '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M5.99 5.99l1.42 1.42M16.59 16.59l1.42 1.42M18.01 5.99l-1.42 1.42M7.41 16.59l-1.42 1.42"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  shield:
    '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/><path d="M9.5 12l2 2 3.5-4"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  trash:
    '<path d="M4.5 7h15M9.5 7V5a1.5 1.5 0 011.5-1.5h2A1.5 1.5 0 0114.5 5v2"/><path d="M6.5 7l.9 11.5A2 2 0 009.4 20h5.2a2 2 0 002-1.5L17.5 7"/>',
  play: '<path d="M8.5 6.5l9.5 5.5-9.5 5.5V6.5z"/>',
  chevronRight: '<path d="M9.5 6.5l5.5 5.5-5.5 5.5"/>',
  chevronDown: '<path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>',
  brand:
    '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M7.5 9h9"/><path d="M7.5 14.5h4.5"/><circle cx="15.5" cy="14.5" r="1.5"/>',
  folder:
    '<path d="M3.5 7.5A2.5 2.5 0 016 5h3.1a2 2 0 011.54.72l1.02 1.28H18a2.5 2.5 0 012.5 2.5v7A2.5 2.5 0 0118 19H6a2.5 2.5 0 01-2.5-2.5v-9z"/>',
  globe:
    '<circle cx="12" cy="12" r="8.5"/><path d="M3.8 12h16.4"/><path d="M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z"/>',
  terminal:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M8 9.5l3 2.5-3 2.5"/><path d="M13 14.5h3.5"/>',
  layers:
    '<path d="M12 3.8l8 4.1-8 4.1-8-4.1 8-4.1z"/><path d="M4 12.1l8 4.1 8-4.1"/><path d="M4 16.2l8 4.1 8-4.1"/>',
  arrowLeft: '<path d="M19 12H5.5"/><path d="M11 6.5L5.5 12 11 17.5"/>',
  sparkles:
    '<path d="M12 3.5l1.55 4.95L18.5 10l-4.95 1.55L12 16.5l-1.55-4.95L5.5 10l4.95-1.55L12 3.5z"/><path d="M18.5 15.2l.65 2.05 2.05.65-2.05.65-.65 2.05-.65-2.05-2.05-.65 2.05-.65.65-2.05z"/>',
  alert: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8v4.5"/><path d="M12 16.2h.01"/>',
  edit: '<path d="M15.8 4.6l3.6 3.6-10.2 10.2-4.2.9.9-4.2L15.8 4.6z"/><path d="M13.6 6.8l3.6 3.6"/>',
};

function buildSvgDataUri(name: IconName): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const URI_CACHE: Record<IconName, string> = {
  overview: buildSvgDataUri("overview"),
  window: buildSvgDataUri("window"),
  mouse: buildSvgDataUri("mouse"),
  launcher: buildSvgDataUri("launcher"),
  general: buildSvgDataUri("general"),
  check: buildSvgDataUri("check"),
  close: buildSvgDataUri("close"),
  shield: buildSvgDataUri("shield"),
  plus: buildSvgDataUri("plus"),
  trash: buildSvgDataUri("trash"),
  play: buildSvgDataUri("play"),
  chevronRight: buildSvgDataUri("chevronRight"),
  chevronDown: buildSvgDataUri("chevronDown"),
  brand: buildSvgDataUri("brand"),
  folder: buildSvgDataUri("folder"),
  globe: buildSvgDataUri("globe"),
  terminal: buildSvgDataUri("terminal"),
  layers: buildSvgDataUri("layers"),
  arrowLeft: buildSvgDataUri("arrowLeft"),
  sparkles: buildSvgDataUri("sparkles"),
  alert: buildSvgDataUri("alert"),
  edit: buildSvgDataUri("edit"),
};

export interface IconProps {
  name: IconName;
  size?: number;
  color: string;
}

export function Icon(props: IconProps) {
  const size = () => props.size ?? 16;
  return (
    <Image
      src={URI_CACHE[props.name]}
      style={{
        width: size(),
        height: size(),
        tintColor: props.color,
        objectFit: "contain",
      }}
    />
  );
}
