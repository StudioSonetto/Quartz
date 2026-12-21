import { markRaw } from "vue";
import Paint from "../../components/shape/Paint.vue";
import data from "./data";

export default {
  ...data,
  icon: "i-carbon-diamond-outline",
  editing: (node) => {
    const { activeTool } = useAtelierStore();

    if (activeTool !== "pen" && activeTool !== "point") return false;

    return (
      useNodeComponents().getNodeComponent(node.id, "core.shape")?.data.kind ===
      "path"
    );
  },
  renderer: {
    element: "div",
    render: (node, ctx): RenderResult => {
      const shape = ctx.data(node, "core.shape");
      const transform = ctx.data(node, "core.transform");
      const path =
        shape.kind === "path" ? ctx.optional(node, "core.path") : undefined;

      const { width, height } = transform.size;
      const fill = coerceBackground(shape.fill);
      const stroke = coerceBackground(shape.stroke);

      const d =
        shape.kind === "path"
          ? contoursToPath(path?.contours ?? [])
          : parametricPath(
              shape.kind as ShapeKind,
              width,
              height,
              shape.radius,
              shape.sides,
              shape.corners,
            );

      return {
        style: {
          ...boxStyle(transform, ctx.scale),
          width: `${width}px`,
          height: `${height}px`,
        },
        inner: {
          component: markRaw(Paint),
          props: {
            d,
            fill: fill.type === "colour" ? fill.value : "none",
            stroke: stroke.type === "colour" ? stroke.value : "none",
            strokeWidth: stroke.type === "colour" ? shape.strokeWidth : 0,
            viewBox: `0 0 ${width} ${height}`,
            fillRule: path?.fillRule,
          },
        },
      };
    },
  },
  handles: {
    scaleContents: (node) => {
      const { getNodeComponent } = useNodeComponents();
      const { updateComponent } = useDeckStore();

      const component = getNodeComponent(node.id, "core.path");
      const shape = getNodeComponent(node.id, "core.shape");

      if (!component || shape?.data.kind !== "path") return undefined;

      const start = component.data.contours as Contour[];

      return {
        move: (sx, sy) => {
          const current = getNodeComponent(node.id, "core.path");

          if (current)
            updateComponent(
              withData(current, { contours: scaleContours(start, sx, sy) }),
            );
        },
      };
    },
  },
} satisfies NodeTypeDef;
