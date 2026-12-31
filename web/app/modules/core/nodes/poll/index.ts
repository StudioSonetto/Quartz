import { markRaw } from "vue";
import Poll from "../../components/poll/Poll.vue";
import data from "./data";

export default {
  ...data,
  icon: "i-carbon-question-answering",
  renderer: {
    element: "div",
    render: (node, ctx): RenderResult => {
      const transform = ctx.data(node, "core.transform");

      return {
        style: {
          ...boxStyle(transform, ctx.scale),
          ...sizeStyle(transform.size),
        },
        inner: {
          component: markRaw(Poll),
          props: {
            key: pollKey(node),
            node,
            poll: ctx.data(node, "core.poll"),
            presenting: ctx.presenting,
          },
        },
      };
    },
  },
} satisfies NodeTypeDef;
