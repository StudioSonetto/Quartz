<template>
  <LandingSection id="pricing" title="Pricing" class="landing-pricing">
    <template #description>
      Upgrade to Pro when you want
      <span class="pricing-depth">more</span> "depth".
    </template>
    <div class="pricing-plans">
      <div data-reveal class="pricing-plan">
        <h3 class="pricing-name">Basic</h3>
        <p class="pricing-price">Free</p>
        <ul class="pricing-features">
          <li>3D: import models, position and animate them</li>
          <li>Animations, events and scripting</li>
          <li>10 decks</li>
          <li>10 MB of assets</li>
        </ul>
        <UIButton to="/atelier" class="pricing-action pricing-action-basic">
          Start free
        </UIButton>
      </div>
      <div data-reveal class="pricing-plan pricing-plan-pro">
        <h3 class="pricing-name">Pro</h3>
        <p class="pricing-price">
          ${{ PRO_PRICE }}
          <span class="pricing-period">USD / 3 months</span>
          <span class="pricing-monthly">${{ PRO_PRICE / 3 }} a month</span>
        </p>
        <ul class="pricing-features">
          <li>Everything in Basic</li>
          <li>Shaders and particles</li>
          <li>Unlimited decks</li>
          <li>100 MB of assets</li>
        </ul>
        <UIButton
          variant="solid"
          to="/api/billing/checkout"
          external
          class="pricing-action"
        >
          Try Pro free for 7 days
        </UIButton>
      </div>
    </div>
  </LandingSection>
</template>

<style scoped lang="postcss">
.landing-pricing {
  .pricing-depth {
    @apply tracking-[0.5em];
  }

  .pricing-plans {
    @apply grid md:grid-cols-2 gap-6;

    .pricing-plan {
      @apply flex flex-col p-6 sm:p-8 lg:p-10 border-rd bg-light-200/4;

      &.pricing-plan-pro {
        @apply bg-accent/40;

        .pricing-action {
          @apply font-500;
        }
      }

      .pricing-name {
        @apply ui-text-4 font-500;
      }

      .pricing-price {
        @apply flex flex-wrap items-baseline gap-x-4 gap-y-2 mt-6;
        @apply ui-text-7 tracking-tight;

        .pricing-period {
          @apply ui-text-4 leading-none tracking-normal text-light-200/60;
        }

        .pricing-monthly {
          @apply ui-text-3 leading-none tracking-normal text-light-200/60;
        }
      }

      .pricing-features {
        @apply flex-1 flex flex-col gap-3 mt-10 mb-12 pl-5;
        @apply ui-text-3 text-light-200/80;

        li::marker {
          @apply text-light-200/40;
        }
      }

      .pricing-action {
        @apply h-12.5 px-0 ui-text-4 whitespace-nowrap;

        &.pricing-action-basic {
          @apply border-transparent bg-light-200/10 hover:bg-light-200;
        }
      }
    }
  }
}
</style>
