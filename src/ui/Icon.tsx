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
  | "edit"
  | "power"
  | "dock"
  | "accessibility"
  | "keyboard"
  | "activity"
  | "hand"
  | "rotateCcw"
  | "move"
  | "maximize"
  | "bringToFront"
  | "fullscreen"
  | "bolt"
  | "scrollVertical"
  | "scrollHorizontal"
  | "crosshair"
  | "gauge"
  | "gesture"
  | "arrowBack"
  | "arrowForward"
  | "mouseMiddle"
  | "ban"
  | "spacebar"
  | "repeat"
  | "hud";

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
  power: '<path d="M12 3.5v8"/><path d="M6.8 6.8a7.5 7.5 0 1010.4 0"/>',
  dock:
    '<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M7.5 16h9"/>',
  accessibility:
    '<circle cx="12" cy="6" r="2"/><path d="M5.5 10.5h13"/><path d="M12 10.5v4.5"/><path d="M9 20l3-5 3 5"/>',
  keyboard:
    '<rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M6.5 9.5h1M10 9.5h1M13.5 9.5h1M17 9.5h.5M7 14.5h10"/>',
  activity:
    '<path d="M3.5 12h3.5l2.5-6.5 4.5 13 2.5-6.5h4"/>',
  hand:
    '<path d="M9 11V6.5a1.5 1.5 0 013 0V11m0-3.5a1.5 1.5 0 013 0V11m0-2a1.5 1.5 0 013 0v4.5a6 6 0 01-6 6h-1a6 6 0 01-5.2-3l-2.3-4a1.5 1.5 0 012.6-1.5L9 13"/>',
  rotateCcw:
    '<path d="M4.5 10a7.5 7.5 0 111.8 6.2"/><path d="M4.5 5.5V10H9"/>',
  move:
    '<path d="M12 3.5v17M3.5 12h17"/><path d="M9.5 6L12 3.5 14.5 6M9.5 18L12 20.5 14.5 18M6 9.5L3.5 12 6 14.5M18 9.5L20.5 12 18 14.5"/>',
  maximize:
    '<path d="M14.5 4.5h5v5M9.5 19.5h-5v-5"/><path d="M19.5 4.5l-6 6M4.5 19.5l6-6"/>',
  bringToFront:
    '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M5.5 15.5h-1A2 2 0 012.5 13.5v-8a2 2 0 012-2h8a2 2 0 012 2v1"/>',
  fullscreen:
    '<path d="M4 9V6a2 2 0 012-2h3M20 9V6a2 2 0 00-2-2h-3M4 15v3a2 2 0 002 2h3M20 15v3a2 2 0 01-2 2h-3"/>',
  bolt: '<path d="M13.2 3.5L5.5 13h6l-.7 7.5 7.7-9.5h-6l.7-7.5z"/>',
  scrollVertical:
    '<path d="M12 4.5v15"/><path d="M8.5 8L12 4.5 15.5 8"/><path d="M8.5 16l3.5 3.5 3.5-3.5"/>',
  scrollHorizontal:
    '<path d="M4.5 12h15"/><path d="M8 8.5L4.5 12 8 15.5"/><path d="M16 8.5l3.5 3.5-3.5 3.5"/>',
  crosshair:
    '<circle cx="12" cy="12" r="6.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>',
  gauge:
    '<path d="M4.5 16.5a8.5 8.5 0 1115 0"/><path d="M12 13l4-4"/><circle cx="12" cy="13" r="1.2"/>',
  gesture:
    '<circle cx="12" cy="12" r="2.2"/><path d="M12 4v3.5M12 16.5V20M4 12h3.5M16.5 12H20"/><path d="M10 6l2-2 2 2M10 18l2 2 2-2M6 10l-2 2 2 2M18 10l2 2-2 2"/>',
  arrowBack: '<path d="M18.5 12h-13"/><path d="M10.5 7l-5 5 5 5"/>',
  arrowForward: '<path d="M5.5 12h13"/><path d="M13.5 7l5 5-5 5"/>',
  mouseMiddle:
    '<rect x="6.5" y="3" width="11" height="18" rx="5.5"/><rect x="10.75" y="6.5" width="2.5" height="5" rx="1.25"/>',
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="M6.2 6.2l11.6 11.6"/>',
  spacebar:
    '<path d="M4 12.5v3a2 2 0 002 2h12a2 2 0 002-2v-3"/>',
  repeat:
    '<path d="M16.5 4.5l3 3-3 3"/><path d="M4.5 11.5v-1a3 3 0 013-3h12"/><path d="M7.5 19.5l-3-3 3-3"/><path d="M19.5 12.5v1a3 3 0 01-3 3h-12"/>',
  hud:
    '<rect x="4.5" y="3.5" width="15" height="17" rx="3"/><path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5"/>',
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
  power: buildSvgDataUri("power"),
  dock: buildSvgDataUri("dock"),
  accessibility: buildSvgDataUri("accessibility"),
  keyboard: buildSvgDataUri("keyboard"),
  activity: buildSvgDataUri("activity"),
  hand: buildSvgDataUri("hand"),
  rotateCcw: buildSvgDataUri("rotateCcw"),
  move: buildSvgDataUri("move"),
  maximize: buildSvgDataUri("maximize"),
  bringToFront: buildSvgDataUri("bringToFront"),
  fullscreen: buildSvgDataUri("fullscreen"),
  bolt: buildSvgDataUri("bolt"),
  scrollVertical: buildSvgDataUri("scrollVertical"),
  scrollHorizontal: buildSvgDataUri("scrollHorizontal"),
  crosshair: buildSvgDataUri("crosshair"),
  gauge: buildSvgDataUri("gauge"),
  gesture: buildSvgDataUri("gesture"),
  arrowBack: buildSvgDataUri("arrowBack"),
  arrowForward: buildSvgDataUri("arrowForward"),
  mouseMiddle: buildSvgDataUri("mouseMiddle"),
  ban: buildSvgDataUri("ban"),
  spacebar: buildSvgDataUri("spacebar"),
  repeat: buildSvgDataUri("repeat"),
  hud: buildSvgDataUri("hud"),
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
