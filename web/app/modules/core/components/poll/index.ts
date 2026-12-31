import Panel from "./Panel.vue";
import data from "./data";

export default {
  ...data,
  icon: "i-carbon-chart-bar",
  inspector: Panel,
  order: 1,
} satisfies ComponentTypeDef;
