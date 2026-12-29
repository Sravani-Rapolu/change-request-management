import {
  ModelComparisonData,
} from "../../../types/dashboard.types";

const previousModelMockImage = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#e2e8f0" />
      <stop offset="100%" stop-color="#cbd5e1" />
    </linearGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#bg)" />
  <rect x="100" y="120" width="1000" height="560" rx="28" fill="#0f172a" opacity="0.08" />
  <rect x="160" y="190" width="880" height="420" rx="24" fill="#ffffff" stroke="#94a3b8" stroke-width="8" />
  <circle cx="360" cy="400" r="110" fill="#fecaca" stroke="#dc2626" stroke-width="10" />
  <rect x="560" y="280" width="260" height="64" rx="12" fill="#e2e8f0" />
  <rect x="560" y="374" width="320" height="44" rx="12" fill="#f1f5f9" />
  <rect x="560" y="442" width="220" height="44" rx="12" fill="#f1f5f9" />
  <text x="160" y="110" font-family="Segoe UI, Arial, sans-serif" font-size="42" font-weight="700" fill="#334155">Previous Model Output</text>
  <text x="560" y="325" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="700" fill="#0f172a">Lower-confidence prediction</text>
  <text x="560" y="404" font-family="Segoe UI, Arial, sans-serif" font-size="28" fill="#475569">Mock comparison image</text>
  <text x="560" y="472" font-family="Segoe UI, Arial, sans-serif" font-size="28" fill="#475569">Used when API has no image URLs</text>
  <text x="310" y="415" font-family="Segoe UI, Arial, sans-serif" font-size="56" font-weight="700" fill="#7f1d1d">OLD</text>
</svg>
`)}`;

const currentModelMockImage = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#dcfce7" />
      <stop offset="100%" stop-color="#bbf7d0" />
    </linearGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#bg)" />
  <rect x="100" y="120" width="1000" height="560" rx="28" fill="#14532d" opacity="0.08" />
  <rect x="160" y="190" width="880" height="420" rx="24" fill="#ffffff" stroke="#86efac" stroke-width="8" />
  <circle cx="360" cy="400" r="110" fill="#bbf7d0" stroke="#16a34a" stroke-width="10" />
  <path d="M310 402l38 38 72-86" fill="none" stroke="#166534" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" />
  <rect x="560" y="280" width="260" height="64" rx="12" fill="#dcfce7" />
  <rect x="560" y="374" width="320" height="44" rx="12" fill="#f0fdf4" />
  <rect x="560" y="442" width="220" height="44" rx="12" fill="#f0fdf4" />
  <text x="160" y="110" font-family="Segoe UI, Arial, sans-serif" font-size="42" font-weight="700" fill="#166534">Current Model Output</text>
  <text x="560" y="325" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="700" fill="#14532d">Improved prediction</text>
  <text x="560" y="404" font-family="Segoe UI, Arial, sans-serif" font-size="28" fill="#166534">Mock comparison image</text>
  <text x="560" y="472" font-family="Segoe UI, Arial, sans-serif" font-size="28" fill="#166534">Used when API has no image URLs</text>
  <text x="300" y="592" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="700" fill="#166534">Confidence ↑</text>
</svg>
`)}`;

const previousModelMockImageAlt = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
  <defs>
    <linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f8fafc" />
      <stop offset="100%" stop-color="#e2e8f0" />
    </linearGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#bg2)" />
  <rect x="120" y="130" width="960" height="540" rx="28" fill="#ffffff" stroke="#cbd5e1" stroke-width="8" />
  <rect x="210" y="240" width="300" height="220" rx="20" fill="#fee2e2" stroke="#ef4444" stroke-width="8" />
  <rect x="620" y="240" width="320" height="42" rx="10" fill="#e2e8f0" />
  <rect x="620" y="315" width="250" height="42" rx="10" fill="#f1f5f9" />
  <rect x="620" y="390" width="290" height="42" rx="10" fill="#f1f5f9" />
  <text x="165" y="105" font-family="Segoe UI, Arial, sans-serif" font-size="38" font-weight="700" fill="#475569">Previous Model Output B</text>
  <text x="260" y="365" font-family="Segoe UI, Arial, sans-serif" font-size="46" font-weight="700" fill="#991b1b">OLD 2</text>
  <text x="620" y="270" font-family="Segoe UI, Arial, sans-serif" font-size="30" font-weight="700" fill="#0f172a">Missed edge-case example</text>
  <text x="620" y="340" font-family="Segoe UI, Arial, sans-serif" font-size="26" fill="#475569">Secondary mock image</text>
  <text x="620" y="415" font-family="Segoe UI, Arial, sans-serif" font-size="26" fill="#475569">for previous model gallery</text>
</svg>
`)}`;

const currentModelMockImageAlt = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
  <defs>
    <linearGradient id="bg3" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f0fdf4" />
      <stop offset="100%" stop-color="#dcfce7" />
    </linearGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#bg3)" />
  <rect x="120" y="130" width="960" height="540" rx="28" fill="#ffffff" stroke="#86efac" stroke-width="8" />
  <rect x="210" y="240" width="300" height="220" rx="20" fill="#dcfce7" stroke="#16a34a" stroke-width="8" />
  <path d="M270 350l56 56 120-138" fill="none" stroke="#166534" stroke-width="22" stroke-linecap="round" stroke-linejoin="round" />
  <rect x="620" y="240" width="320" height="42" rx="10" fill="#dcfce7" />
  <rect x="620" y="315" width="250" height="42" rx="10" fill="#f0fdf4" />
  <rect x="620" y="390" width="290" height="42" rx="10" fill="#f0fdf4" />
  <text x="165" y="105" font-family="Segoe UI, Arial, sans-serif" font-size="38" font-weight="700" fill="#166534">Current Model Output B</text>
  <text x="245" y="540" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="700" fill="#166534">Recovered edge case</text>
  <text x="620" y="270" font-family="Segoe UI, Arial, sans-serif" font-size="30" font-weight="700" fill="#14532d">Improved on difficult sample</text>
  <text x="620" y="340" font-family="Segoe UI, Arial, sans-serif" font-size="26" fill="#166534">Secondary mock image</text>
  <text x="620" y="415" font-family="Segoe UI, Arial, sans-serif" font-size="26" fill="#166534">for current model gallery</text>
</svg>
`)}`;

const previousModelMockImageThird = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
  <rect width="1200" height="800" fill="#f8fafc" />
  <rect x="120" y="110" width="960" height="580" rx="28" fill="#ffffff" stroke="#dbeafe" stroke-width="8" />
  <rect x="190" y="220" width="390" height="280" rx="24" fill="#e0f2fe" stroke="#38bdf8" stroke-width="8" />
  <circle cx="390" cy="360" r="78" fill="#fca5a5" opacity="0.9" />
  <text x="310" y="372" font-family="Segoe UI, Arial, sans-serif" font-size="36" font-weight="700" fill="#7f1d1d">OLD 3</text>
  <text x="640" y="265" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="700" fill="#0f172a">Variant sample</text>
  <text x="640" y="340" font-family="Segoe UI, Arial, sans-serif" font-size="26" fill="#475569">Another previous-model</text>
  <text x="640" y="390" font-family="Segoe UI, Arial, sans-serif" font-size="26" fill="#475569">mock image for scrolling</text>
</svg>
`)}`;

const currentModelMockImageThird = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
  <rect width="1200" height="800" fill="#ecfccb" />
  <rect x="120" y="110" width="960" height="580" rx="28" fill="#ffffff" stroke="#bef264" stroke-width="8" />
  <rect x="190" y="220" width="390" height="280" rx="24" fill="#dcfce7" stroke="#22c55e" stroke-width="8" />
  <circle cx="390" cy="360" r="78" fill="#4ade80" opacity="0.95" />
  <text x="300" y="372" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="700" fill="#14532d">NEW 3</text>
  <text x="640" y="265" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="700" fill="#14532d">Variant sample improved</text>
  <text x="640" y="340" font-family="Segoe UI, Arial, sans-serif" font-size="26" fill="#166534">Another current-model</text>
  <text x="640" y="390" font-family="Segoe UI, Arial, sans-serif" font-size="26" fill="#166534">mock image for scrolling</text>
</svg>
`)}`;

export const modelComparisonMock: ModelComparisonData =
{
  oldModel:
    "Master Model V1",

  newModel:
    "Master Model V2",

  previousImageUrl:
    previousModelMockImage,

  previousImages:
    [
      previousModelMockImage,
      previousModelMockImageAlt,
      previousModelMockImageThird,
    ],

  currentImageUrl:
    currentModelMockImage,

  currentImages:
    [
      currentModelMockImage,
      currentModelMockImageAlt,
      currentModelMockImageThird,
    ],

  metrics: [
    {
      name: "Accuracy",
      oldValue: 87,
      newValue: 91,
    },
    {
      name: "Precision",
      oldValue: 84,
      newValue: 80,
    },
    {
      name: "Recall",
      oldValue: 79,
      newValue: 85,
    },
    {
      name: "F1 Score",
      oldValue: 81,
      newValue: 89,
    },
  ],

  improvedDevices: [
    {
      name: "ATL-R7",
      delta: 12,
    },
    {
      name: "CHI-R3",
      delta: 8,
    },
    {
      name: "DAL-R8",
      delta: 6,
    },
    {
      name: "PHX-R1",
      delta: 4,
    },
  ],

  regressedDevices: [
    {
      name: "NYC-R2",
      delta: -3,
    },
    {
      name: "SEA-R4",
      delta: -2,
    },
  ],

  classes: [
    {
      name: "Pole",
      oldValue: 88,
      newValue: 83,
    },
    {
      name: "Transformer",
      oldValue: 76,
      newValue: 84,
    },
    {
      name: "Insulator",
      oldValue: 79,
      newValue: 91,
    },
    {
      name: "Switch",
      oldValue: 82,
      newValue: 89,
    },
  ],
};