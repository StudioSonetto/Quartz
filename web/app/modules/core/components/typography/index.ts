import Panel from "./Panel.vue";
import data from "./data";

export default {
  ...data,
  icon: "i-carbon-text-font",
  inspector: Panel,
} satisfies ComponentTypeDef;
