import Panel from "./Panel.vue";
import data from "./data";

export default {
  ...data,
  icon: "i-carbon-term",
  inspector: Panel,
  order: -1,
} satisfies ComponentTypeDef;
