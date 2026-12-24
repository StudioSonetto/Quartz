import Panel from "./Panel.vue";
import data from "./data";

export default {
  ...data,
  icon: "i-carbon-arrows-horizontal",
  inspector: Panel,
  order: 2,
} satisfies ComponentTypeDef;
