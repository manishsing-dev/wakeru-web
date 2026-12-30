'use client';

import { useState } from 'react';
import { ThemeBackdrop } from '@/components/theming/ThemeBackdrop';
import { usePublicLandingSeasonalTheme } from '@/hooks/useSeasonalThemes';
import { IconArrow, IconCalendar, IconCheck, IconPin, IconReceipt, IconRoute, IconUsers, IconWallet } from '../lib/icons';
import { buildDemoLedger, demoMoney, demoTrips, demoTravelers } from '../lib/demoLedger';
import styles from './Hero.module.css';

const VIEWS = ['Plan','Expenses','Balances'] as const;
const FEATURES = [
  {label:'Build one shared itinerary',icon:IconRoute},
  {label:'Record costs as you go',icon:IconReceipt},
  {label:'Know who owes what',icon:IconCheck},
];

export default function Hero() {
  const [tripId,setTripId] = useState<string>(demoTrips[0].id);
  const [view,setView] = useState<(typeof VIEWS)[number]>('Balances');
  const { data:seasonalTheme } = usePublicLandingSeasonalTheme();
  const trip = demoTrips.find(item=>item.id===tripId) ?? demoTrips[0];
  const { total,share,balances } = buildDemoLedger(trip.expenses);
  const money = (amount:number)=>demoMoney(amount,trip.currency);

  return <section id="top" className={styles.hero} aria-labelledby="hero-heading">
    {/** Decorative original vector is not an image/background LCP candidate. */}
    <svg aria-hidden="true" focusable="false" className="landing-hero-contour" viewBox="0 0 920 620" fill="none">
      <g stroke="#9ab9a0" strokeWidth="1.1" strokeOpacity=".13">
        <path d="M-30 598C130 538 126 429 274 387S506 450 653 331 735 96 965 104"/>
        <path d="M-30 628C146 558 145 457 296 415S528 471 677 355 760 124 967 133"/>
        <path d="M4 655C178 580 165 480 318 441S555 499 700 381 782 151 969 164"/>
        <path d="M84 655C237 584 216 505 353 470S582 528 727 406 806 180 969 196"/>
        <path d="M169 655C304 590 281 536 398 503S610 553 754 437 830 213 969 230"/>
      </g>
      <path d="M28 562C149 510 116 392 274 351S518 406 635 292 730 60 888 55" stroke="#e9bc74" strokeOpacity=".44" strokeWidth="1.5" strokeDasharray="3 8" strokeLinecap="round"/>
      <g fill="#e9bc74" fillOpacity=".5">
        <circle cx="28" cy="562" r="3"/>
        <circle cx="274" cy="351" r="3"/>
        <circle cx="635" cy="292" r="3"/>
        <circle cx="888" cy="55" r="3"/>
      </g>
      <g transform="translate(800 112)" stroke="#e9bc74" strokeOpacity=".32">
        <circle r="40"/>
        <circle r="31" strokeDasharray="1 5"/>
        <path d="M0-45V45M-45 0H45M0-29 7-7 29 0 7 7 0 29-7 7-29 0-7-7Z"/>
        <path d="M0-29 7-7 0 0-7-7Z" fill="#e9bc74" fillOpacity=".2"/>
      </g>
      <path d="M498 70v12m-6-6h12M576 125v8m-4-4h8M878 213v10m-5-5h10" stroke="#e9bc74" strokeOpacity=".44" strokeLinecap="round"/>
    </svg>
    <div className={styles.container}>
      <div className={styles.editorial}>
        <p className={styles.kicker}><span aria-hidden="true"/>Boarding · Group travel, sorted</p>
        <h1 id="hero-heading">Travel together.<br/><em>Stay on the same page.</em></h1>
        <p className={styles.intro}>Plan your days, track shared costs, and settle up with friends. Less coordination, more memories.</p>
        <ul className={styles.benefits} aria-label="Wakeru benefits">
          {FEATURES.map(({label,icon:Icon})=><li key={label}><Icon size={19} aria-hidden="true"/>{label}</li>)}
        </ul>
        <div className={styles.actions}>
          <a href="/dashboard" className={styles.primary}>Create Your Trip <IconArrow size={20} aria-hidden="true"/></a>
          <a href="#how" className={styles.secondary}>See How It Works <span aria-hidden="true">↓</span></a>
        </div>
        <p className={styles.subtle}>For friends, families and group trip organizers.</p>
      </div>
      <div className={styles.showcase}>
        <div className={styles.landscape}>
          <ThemeBackdrop surface="landing" theme={seasonalTheme} defaultLandingImageSrc="/wakeru-product-hero.jpg"
            defaultLandingAvifSrcSet="/wakeru-product-hero-480.avif 480w, /wakeru-product-hero-768.avif 768w, /wakeru-product-hero-1100.avif 1100w, /wakeru-product-hero-1672.avif 1672w"
            defaultLandingWebpSrcSet="/wakeru-product-hero-480.webp 480w, /wakeru-product-hero-768.webp 768w, /wakeru-product-hero-1100.webp 1100w, /wakeru-product-hero-1672.webp 1672w"
            defaultLandingImageSizes="(max-width: 900px) calc(100vw - 36px), (max-width: 1440px) 48vw, 700px"/>
          <div className={styles.landscapeCaption}>
            <span className={styles.location}><IconPin size={17} aria-hidden="true"/> THE WORLD AWAITS</span>
            <span>THE WAKERU WAY / 01</span>
          </div>
        </div>
        <div className={styles.showcaseNote}>
          <span>Wakeru on web and mobile</span>
          <a href="#trip-preview">Try a sample trip <span aria-hidden="true">↓</span></a>
        </div>
      </div>
    </div>
    <div className={styles.journeyStrip}><span>THE COMPLETE TRIP, IN ONE PLACE</span><ol><li>01 / PLAN</li><li>02 / TRACK</li><li>03 / SETTLE</li><li>04 / REMEMBER</li></ol></div>
    <section id="trip-preview" className={styles.demoBand} aria-labelledby="demo-heading">
      <div className={styles.demoIntro}>
        <p className={styles.kicker}><span aria-hidden="true"/>Try the workspace</p>
        <h2 id="demo-heading">See a shared trip come together.</h2>
        <p>Pick a fictional trip, then switch between its plan, expenses and balances to see how Wakeru keeps your group on the same page.</p>
        <span className={styles.subtle}>No account required to explore this example.</span>
      </div>
      <section className={styles.demo} aria-label="Illustrative interactive trip preview">
          <div className={styles.demoHeader}>
            <div className={styles.demoBrand}><span className={styles.demoIcon}><IconRoute size={21} aria-hidden="true"/></span><div><p>TRIP WORKSPACE</p><strong>See Wakeru in action</strong></div></div>
            <span className={styles.example}>INTERACTIVE EXAMPLE</span>
          </div>
          <div className={styles.tripHead}>
            <label htmlFor="hero-example-trip">Sample trip</label>
            <select id="hero-example-trip" value={trip.id} onChange={event=>setTripId(event.target.value)}>
              {demoTrips.map(item=><option value={item.id} key={item.id}>{item.title}</option>)}
            </select>
            <span className={styles.tripMeta}><IconUsers size={15} aria-hidden="true"/>{demoTravelers.length} travelers · <IconCalendar size={15} aria-hidden="true"/>{trip.days} days</span>
          </div>
          <div className={styles.tabs} aria-label="Trip preview view">
            {VIEWS.map(item=><button type="button" key={item} aria-pressed={view===item} onClick={()=>setView(item)}>{item}</button>)}
          </div>
          <div className={styles.preview} aria-live="polite">
            {view==='Plan'? <ol className={styles.rows}>{trip.stops.map((name,i)=><li key={name}><span className={styles.rowNumber}>D{i+1}</span><strong>{name}</strong></li>)}</ol>
              :view==='Expenses'? <><div className={styles.total}><span>Total recorded costs</span><strong>{money(total)}</strong></div><ul className={styles.rows}>{trip.expenses.map(row=><li key={row.title}><span><strong>{row.title}</strong><small>Paid by {row.payer}</small></span><b>{money(row.amount)}</b></li>)}</ul></>
              : <><div className={styles.figures}><div><span>Shared costs</span><strong>{money(total)}</strong></div><div><span>Equal share each</span><strong>{money(share)}</strong></div></div><ul className={styles.rows}>{balances.map(row=><li key={row.name}><strong>{row.name}</strong><span className={row.net>0?styles.receive:row.net<0?styles.pay:styles.balanced}>{row.net>0?'Receives '+money(row.net):row.net<0?'Owes '+money(-row.net):'Settled'}</span></li>)}</ul></>}
          </div>
          <p className={styles.demoFoot}><IconWallet size={14} aria-hidden="true"/> Fictional sample data. No booking or payment is made.</p>
      </section>
    </section>
  </section>;
}
