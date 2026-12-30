import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const runtime = 'nodejs';
export const alt =
  'Wakeru — Group Travel Splitting, Direct Hotel Bookings & Wanderlust Itineraries';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default async function OpenGraphImage() {
  const logo = await readFile(join(process.cwd(), 'public', 'brand', 'wakeru-icon-v1-192.png'));
  const logoSrc = `data:image/png;base64,${logo.toString('base64')}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px',
          background: 'linear-gradient(135deg, #0c1420 0%, #17263a 60%, #24374f 100%)',
          color: '#fcf8ee',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders this embedded data URL. */}
          <img
            src={logoSrc}
            alt=""
            width={72}
            height={72}
            style={{ borderRadius: '18px' }}
          />
          <div
            style={{
              fontSize: '26px',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#ffb350',
            }}
          >
            Wakeru
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '960px' }}>
          <div
            style={{
              fontSize: '64px',
              fontWeight: 800,
              lineHeight: 1.08,
              color: '#fcf8ee',
            }}
          >
            Plan Wanderlust Trips. Book Hotels Direct. Split Every Rupee.
          </div>
          <div
            style={{
              fontSize: '28px',
              lineHeight: 1.35,
              color: '#cbd5e1',
            }}
          >
            Smart group expense splitting, min-cash-flow settlements, AI receipt OCR, and zero-commission stays &amp; local experiences.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '20px',
            fontSize: '22px',
            fontWeight: 600,
            color: '#5dd6cc',
          }}
        >
          <span>Split Smarter</span>
          <span>•</span>
          <span>Direct Stay Booking</span>
          <span>•</span>
          <span>Wanderlust Blueprints</span>
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
