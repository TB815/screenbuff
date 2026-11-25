import { type ComponentProps, createElement, forwardRef } from "react";

/**
 * A stand-in for react-native-svg on the web. The icon library (lucide-react-native) draws with
 * react-native-svg's <Svg>, <Path> and friends; in a browser those are just ordinary SVG
 * elements, so this renders them directly. It avoids bundling react-native-svg's own web build,
 * which pulls in native-only code. Phones use the real react-native-svg.
 */
function svgElement<Tag extends keyof React.JSX.IntrinsicElements>(tag: Tag) {
  return forwardRef<SVGElement, ComponentProps<Tag> & { testID?: string }>(
    ({ testID, ...props }, ref) =>
      createElement(tag, { ...props, ref, ...(testID ? { "data-testid": testID } : {}) }),
  );
}

export const Svg = svgElement("svg");
export const Path = svgElement("path");
export const Circle = svgElement("circle");
export const Ellipse = svgElement("ellipse");
export const G = svgElement("g");
export const Line = svgElement("line");
export const Polygon = svgElement("polygon");
export const Polyline = svgElement("polyline");
export const Rect = svgElement("rect");
