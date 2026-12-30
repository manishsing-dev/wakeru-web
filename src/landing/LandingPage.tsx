import styles from "./LandingPage.module.css";
import "./EvergreenLanding.css";
import "./LandingPatterns.css";
import Nav from "./components/Nav";
import LandingMotion from "./components/LandingMotion";
import Hero from "./components/Hero";
import { Problem, ValueModules } from "./components/Sections1";
import { Planner, Splitter, Timeline } from "./components/Sections2";
import { Finance, Settlement, Receipts } from "./components/Sections3";
import { MapSection, Friends, Reminders } from "./components/Sections4";
import { Insights, Achievements, Story, YearReview } from "./components/Sections5";
import { Comparison, HowItWorks, Mobile, Security } from "./components/Sections6";
import { Testimonials, FeatureGrid, Pricing, Faq, FinalCta, Footer } from "./components/Sections7";
import { VendorCommerce, SmartKey, AdminConsole, DirectBooking } from "./components/Sections8";
import { AIReceipt, WhatsAppSettlement, ExpeditionSchedule, MultiCurrency, DiscoverDirectory } from "./components/Sections9";

export default function LandingPage() {
  return (
    <div data-landing-motion-root data-landing-palette="evergreen" className={`${styles.root} landing-page w-full min-w-0 max-w-none m-0 font-body bg-white text-ink selection:bg-coral selection:text-white min-h-screen`}>
      <a href="#landing-main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[80] focus:bg-white focus:p-3 focus:text-ink">Skip to content</a>
      <Nav />
      <main id="landing-main" className="w-full min-w-0">
        <Hero />
        <HowItWorks />
        <ValueModules />
        <Problem />
        <Planner />
        <ExpeditionSchedule />
        <Splitter />
        <Settlement />
        <DirectBooking />
        <DiscoverDirectory />
        <Story />
        <Timeline />
        <Finance />
        <MultiCurrency />
        <Receipts />
        <AIReceipt />
        <WhatsAppSettlement />
        <MapSection />
        <Friends />
        <Reminders />
        <Insights />
        <Achievements />
        <YearReview />
        <VendorCommerce />
        <SmartKey />
        <AdminConsole />
        <Mobile />
        <Security />
        <Comparison />
        <Testimonials />
        <FeatureGrid />
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
      <LandingMotion />
    </div>
  );
}
