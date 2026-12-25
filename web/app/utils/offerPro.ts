export function offerPro(
  question = "Shaders and particles are part of Pro. Upgrade?",
) {
  if (confirm(question)) window.location.assign("/api/billing/checkout");
}
