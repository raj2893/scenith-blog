"use client";

import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from "react";
import axios from "axios"; 
import { motion, AnimatePresence } from "framer-motion";
import { FaTimes, FaMoon, FaSun } from "react-icons/fa";
import { API_BASE_URL, CDN_URL } from "@/app/config";
import './create-ai-content.css';
import CustomDropdown from "./CustomDropdown";
import "./workspace/studio.css";
import StudioShell from "./workspace/StudioShell";
import StudioSidebar from "./workspace/StudioSidebar";
import StudioTopbar from "./workspace/StudioTopbar";
import StudioHistoryRail from "./workspace/StudioHistoryRail";
import Tip from "./tips/Tip";
import StudioNewFeatureCard from "@/app/components/StudioNewFeatureCard";
import Coachmark from "@/app/components/Coachmark";

import {
  STUDIO_FLAGS,
  StudioHistoryItem,
  studioTitleFromPrompt,
} from "./workspace/studio.config";

function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

// ─── Types ────────────────────────────────────────────────────────────────────

type Tab = "voice" | "image" | "video";

interface UserProfile {
  email: string;
  firstName: string;
  lastName: string;
  picture: string | null;
  googleAuth: boolean;
  role: string;
}

interface Voice {
  voiceName: string;
  humanName?: string;
  language: string;
  gender: string;
  profileUrl: string;
  languageCode: string;
  voiceStyle?: string;
  voiceId?: string;
  provider?: string;
}

interface TtsUsage {
  balance: number;
  planType: string;
  maxCharsPerRequest: number;
  isPaid: boolean;
  voiceCharsUsed: number;
  voiceCharsLimit: number;
}

interface ImageUsage {
  balance: number;
  planType: string;
  expiresAt: string | "N/A";
  availableModels: {
    id: string;
    displayName: string;
    creditsPerImage: number;
    accessible: boolean;
  }[];
}
interface VideoCredits {
  balance: number;
  planType: string;
  expiresAt: string | "N/A";
  creditCosts: any[];
  freeVideoUsed: boolean;
}

interface VideoJob {
  id: number;
  falRequestId: string;
  model: string;
  modelDisplayName: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  prompt: string;
  durationSeconds: number;
  audioEnabled: boolean;
  aspectRatio: string;
  creditsUsed: number;
  resolution: string;
  videoUrl?: string | null;
  createdAt: string;
  completedAt: string | null;
  errorMessage?: string;
}

interface GeneratedImage {
  id: number;
  imagePath: string;
  prompt: string;
  resolution: string;
  createdAt: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

/* const IMAGE_STYLE_PRESETS = [
  { value: "realistic", label: "Realistic", icon: "📷" },
  { value: "artistic", label: "Artistic", icon: "🎨" },
  { value: "anime", label: "Anime", icon: "🎌" },
  { value: "digital-art", label: "Digital Art", icon: "💻" },
  { value: "3d-render", label: "3D Render", icon: "🎮" },
  { value: "fantasy", label: "Fantasy", icon: "🧙" },
  { value: "sci-fi", label: "Sci-Fi", icon: "🚀" },
  { value: "vintage", label: "Vintage", icon: "📼" },
]; */

const IMAGE_MODEL_CONFIG: Record<
  string,
  {
    sizes: { value: string; label: string; icon: string }[];
    qualities: { value: string; label: string; creditsExtra: number }[];
    supportsImg2Img: boolean;
    flatPrice: boolean;
  }
> = {
  // Google-direct (Gemini). Resolution drives credits; aspect ratio is free.
  NANO_BANANA_3: {
    flatPrice: false,
    supportsImg2Img: true,
    sizes: [
      { value: "square",    label: "Square (1:1)",     icon: "⬛" },
      { value: "landscape", label: "Landscape (16:9)", icon: "🖥️" },
      { value: "portrait",  label: "Portrait (9:16)",  icon: "📱" },
      { value: "wide",      label: "Wide (3:2)",       icon: "🌄" },
      { value: "tall",      label: "Tall (2:3)",       icon: "📄" },
    ],
    qualities: [
      { value: "1k", label: "1K", creditsExtra: 0 },
      { value: "2k", label: "2K", creditsExtra: 0 },
      { value: "4k", label: "4K", creditsExtra: 0 },
      { value: "8k", label: "8K", creditsExtra: 0 },
    ],
  },
  NANO_BANANA_PRO: {
    flatPrice: false,
    supportsImg2Img: true,
    sizes: [
      { value: "square",    label: "Square (1:1)",     icon: "⬛" },
      { value: "landscape", label: "Landscape (16:9)", icon: "🖥️" },
      { value: "portrait",  label: "Portrait (9:16)",  icon: "📱" },
      { value: "wide",      label: "Wide (3:2)",       icon: "🌄" },
      { value: "tall",      label: "Tall (2:3)",       icon: "📄" },
    ],
    qualities: [
      { value: "2k", label: "2K Premium", creditsExtra: 0 },
      { value: "4k", label: "4K Ultra",   creditsExtra: 0 },
    ],
  },
  // fal.ai Seedream — aspect ratio not wired server-side, so square only.
  SEEDREAM_5_5: {
    flatPrice: false,
    supportsImg2Img: true,
    sizes: [
      { value: "square", label: "Square (1:1)", icon: "⬛" },
    ],
    qualities: [
      { value: "1k", label: "1K", creditsExtra: 0 },
      { value: "2k", label: "2K", creditsExtra: 0 },
      { value: "4k", label: "4K", creditsExtra: 0 },
    ],
  },
  // Black Forest Labs FLUX 3.1 (Fast) — flat price, single resolution.
  FLUX_3_1_FAST: {
    flatPrice: true,
    supportsImg2Img: false,
    sizes: [
      { value: "square", label: "Square (1:1)", icon: "⬛" },
    ],
    qualities: [
      { value: "1k", label: "Fast", creditsExtra: 0 },
    ],
  },
};
const MODEL_LOGOS: Record<string, string> = {
  // Image models
  NANO_BANANA_3:        "https://cdn.scenith.in/brand-logos/Google%20Logo.webp",
  NANO_BANANA_PRO:      "https://cdn.scenith.in/brand-logos/Google%20Logo.webp",
  FLUX_3_1_FAST:        "https://cdn.scenith.in/brand-logos/Flux%20logo.png",
  // Seedream 5.5 (ByteDance / fal) has no brand-logo asset yet.
  // Video models — ACTIVE (keys match exact API IDs from VideoGenModel.name())
  H3_MAX_TURBO:         "https://cdn.scenith.in/brand-logos/Hailuo%20Logo.jpg",   // MiniMax = Hailuo
  WAN_3_0:              "https://cdn.scenith.in/brand-logos/WanNew%20ai%20logo.png",
  GEMINI_OMNI_1_2:      "https://cdn.scenith.in/brand-logos/Google%20Logo.webp",
  KLING_3_0_PRO:        "https://cdn.scenith.in/brand-logos/Kling%20logo.webp",
  KLING_4_0:            "https://cdn.scenith.in/brand-logos/Kling%20logo.webp",
  KLING_AVATAR_STD:     "https://cdn.scenith.in/brand-logos/Kling%20logo.webp",
  KLING_AVATAR_PRO:     "https://cdn.scenith.in/brand-logos/Kling%20logo.webp",
  // SEEDANCE_2_FAST / SEEDANCE_2_MINI (ByteDance Seedance) — no brand-logo asset yet
  // Video models — RETIRED (kept so old history rows still show a logo)
  WAN_2_5:              "https://cdn.scenith.in/brand-logos/WanNew%20ai%20logo.png",
  KLING_2_5_TURBO:      "https://cdn.scenith.in/brand-logos/Kling%20logo.webp",
  KLING_2_6_PRO:        "https://cdn.scenith.in/brand-logos/Kling%20logo.webp",
  VEO_3_1_FAST:         "https://cdn.scenith.in/brand-logos/Google%20Logo.webp",
  VEO_3_1:              "https://cdn.scenith.in/brand-logos/Google%20Logo.webp",
  GROK_IMAGINE:         "https://cdn.scenith.in/brand-logos/Grok.png",
  RUNWAY_GEN_4_5:       "https://cdn.scenith.in/brand-logos/Runway%20Logo.png",
  HAILUO_02_PRO:        "https://cdn.scenith.in/brand-logos/Hailuo%20Logo.jpg",
  LUMA_RAY_3_1:         "https://cdn.scenith.in/brand-logos/Luma%20Ray%20Logo.png",
  COSMOS_PREDICT_2_5:   "https://cdn.scenith.in/brand-logos/Cosmos%20Logo.png",
  // Voice providers
  GOOGLE:               "https://cdn.scenith.in/brand-logos/Google%20Logo.webp",
  OPENAI:               "https://cdn.scenith.in/brand-logos/Chatgpt%20logo.webp",
  AZURE:                "https://cdn.scenith.in/brand-logos/Azure%20logo.png",
};

const ModelLogo: React.FC<{ modelKey: string; size?: number }> = ({ modelKey, size = 15 }) => {
  const src = MODEL_LOGOS[modelKey];
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      style={{
        width: size,
        height: size,
        objectFit: "contain",
        objectPosition: "center",
        borderRadius: 3,
        flexShrink: 0,
        display: "inline-block",
        pointerEvents: "none",
      }}
    />
  );
};

const getImageCreditCost = (
  modelId: string,
  size: string,
  quality: string
): number => {
  const q = (quality || "2k").toLowerCase();
  switch (modelId) {
    case "NANO_BANANA_3":
      if (q === "1k") return 7;
      if (q === "4k") return 22;
      if (q === "8k") return 64;
      return 10;                      // 2k
    case "NANO_BANANA_PRO":
      return q === "4k" ? 46 : 26;    // 1k / 2k = 26
    case "SEEDREAM_5_5":
      if (q === "4k") return 23;
      if (q === "1k" || q === "1.5k") return 6;
      return 10;                      // 2k
    case "FLUX_3_1_FAST":
      return 5;                       // flat
    default:
      return 5;
  }
};
const VIDEO_ASPECT_RATIOS = [
  { value: "16:9", label: "16:9", icon: "🖥️" },
  { value: "9:16", label: "9:16", icon: "📱" },
  { value: "1:1", label: "1:1", icon: "⬛" },
];


const VIDEO_RESOLUTION_OPTIONS: Record<string, { value: string; label: string; icon: string }[]> = {
  wan: [
    { value: "480p",  label: "480p",  icon: "📱" },
    { value: "720p",  label: "720p",  icon: "💻" },
    { value: "1080p", label: "1080p", icon: "🖥️" },
  ],
  grok: [
    { value: "480p", label: "480p", icon: "📱" },
    { value: "720p", label: "720p", icon: "💻" },
  ],
  luma: [
    { value: "720p",  label: "720p",  icon: "💻" },
    { value: "1080p", label: "1080p", icon: "🖥️" },
  ],
};

// Logged-out preview only. Logged-in users get the live list + exact credit
// matrix from GET /api/video-gen/models. `cr` here is a representative "from"
// cost (5s at the model's cheapest resolution) matching VideoGenModel pricing.
const STATIC_VIDEO_MODELS = [
  { id: "H3_MAX_TURBO",    name: "MiniMax H3 Max Turbo", cr: 24,  supportsAudio: false },
  { id: "GEMINI_OMNI_1_2", name: "Gemini Omni 1.2",      cr: 26,  supportsAudio: false },
  { id: "WAN_3_0",         name: "Wan 3.0",              cr: 47,  supportsAudio: true  },
  { id: "SEEDANCE_2_MINI", name: "Seedance 2.0 Mini",    cr: 68,  supportsAudio: true  },
  { id: "SEEDANCE_2_FAST", name: "Seedance 2.0 Fast",    cr: 102, supportsAudio: true  },
  { id: "KLING_3_0_PRO",   name: "Kling 3.0 Pro",        cr: 106, supportsAudio: true  },
  { id: "KLING_4_0",       name: "Kling 4.0",            cr: 148, supportsAudio: false },
];

/**
 * Mirrors VideoGenModel.calculateCredits() from the backend (active fal.ai models).
 *   credits = ceil(seconds × ratePerSecondUsd × 188)   (188 credits = $1 of API cost)
 * Shows the live cost in the UI before submitting; the backend re-computes and is
 * the source of truth. Only Kling 3.0 Pro changes price with audio.
 * NOTE: Seedance reference-to-video is ×0.6 server-side; this shows the full price.
 */
const CREDITS_PER_USD = 188;
const calcVideoCredits = (
  modelId: string,
  durationSeconds: number,
  audioOn: boolean,
  resolution: string
): number => {
  const res = resolution?.toLowerCase() || "";
  const id = modelId?.toUpperCase() || "";
  const credits = (ratePerSec: number) => Math.ceil(durationSeconds * ratePerSec * CREDITS_PER_USD);

  switch (id) {
    case "H3_MAX_TURBO":     // 480p $0.025 · 768p $0.04 · 1080p $0.08
      return credits(res === "480p" ? 0.025 : res === "1080p" ? 0.08 : 0.04);
    case "WAN_3_0":          // 480p $0.05 · 720p $0.10 · 1080p $0.20
      return credits(res === "480p" ? 0.05 : res === "1080p" ? 0.20 : 0.10);
    case "GEMINI_OMNI_1_2":  // 360p $0.0273 · 720p $0.0819 · 1080p $0.1229 · 4K $0.2457
      return credits(res === "360p" ? 0.0273 : res === "1080p" ? 0.1229 : res === "4k" ? 0.2457 : 0.0819);
    case "KLING_3_0_PRO":    // 1080p only; audio toggles price
      return credits(audioOn ? 0.168 : 0.112);
    case "KLING_4_0":        // 720p $0.157 · 1080p $0.235 · 4K $0.549
      return credits(res === "720p" ? 0.157 : res === "4k" ? 0.549 : 0.235);
    case "SEEDANCE_2_FAST":  // 480p $0.1076 · 720p $0.2419
      return credits(res === "480p" ? 0.1076 : 0.2419);
    case "SEEDANCE_2_MINI":  // 480p $0.0721 · 720p $0.1547
      return credits(res === "480p" ? 0.0721 : 0.1547);
    case "KLING_AVATAR_STD": // billed per second of input audio
      return credits(0.0562);
    case "KLING_AVATAR_PRO":
      return credits(0.115);
    default:
      return credits(0.10); // unknown model — conservative estimate
  }
};

/**
 * Per-model DEFAULT settings — the state the composer lands in the instant you
 * select the model. Declared once here and used by BOTH the "set defaults on
 * model change" effect AND the picker dropdown, so the price shown next to a
 * model always equals what you'll actually see once it's selected.
 */
const defaultVideoResolution = (modelId: string): string => {
  const id = modelId?.toUpperCase() || "";
  if (id.includes("WAN")) return "480p";
  if (id === "GROK_IMAGINE") return "480p";
  if (id === "LUMA_RAY_3_1") return "720p";
  return "1080p";
};
const defaultVideoDuration = (modelId: string): number => {
  const id = modelId?.toUpperCase() || "";
  if (id === "VEO_3_1" || id === "VEO_3_1_FAST") return 4;
  if (id === "HAILUO_02_PRO") return 6;
  return 5;
};
/**
 * Price shown next to each model in the PICKER: that model priced at its own
 * default settings (no audio). A pure function of the model, so the list never
 * re-prices when you switch models — the old bug priced every row with the
 * single shared videoResolution, which the effect mutated on every switch, so
 * selecting one model silently re-priced all the others. The selected model's
 * exact live price (incl. manual resolution/duration/audio) is still shown on
 * the button; the backend re-computes and is the source of truth at submit.
 */
const pickerVideoCredits = (modelId: string): number =>
  calcVideoCredits(modelId, defaultVideoDuration(modelId), false, defaultVideoResolution(modelId));

const PROMPT_SUGGESTIONS: Record<Tab, { label: string; prompt: string }[]> = {
  voice: [
    {
      label: "🎬 YT Intro",
      prompt: "What's up everyone! Welcome back to the channel — today we're uncovering something that's going to completely change the way you think. Stay until the end, you won't regret it.",
    },
    {
      label: "🚀 Startup Pitch",
      prompt: "Every great company started with one bold idea. Ours is simpler than you think — and it's already changing how millions of people work, create, and connect.",
    },
    {
      label: "🧘 Sleep Meditation",
      prompt: "Let your body sink into the ground beneath you. With every breath, feel the tension melt away. Tonight, you are safe. Tonight, you rest deeply.",
    },
    {
      label: "📚 Audiobook Narrator",
      prompt: "It was a cold Tuesday morning when Detective Reyes first noticed the pattern. Three cities. Three crimes. One impossible signature left behind each time.",
    },
    {
      label: "🎮 Game Trailer",
      prompt: "In a world where the gods have fallen silent, one warrior carries the last ember of hope. The battle for the realm begins now. Are you ready?",
    },
    {
      label: "📰 News Anchor",
      prompt: "Good evening. Tonight's top stories — a breakthrough in quantum computing, rising tensions at the summit, and the unexpected discovery reshaping modern medicine.",
    },
    {
      label: "💼 Corporate Training",
      prompt: "Welcome to Day One. Over the next thirty minutes, you'll learn the three core principles that define how we work, why we exist, and what we expect from every team member.",
    },
    {
      label: "🍕 Food Ad",
      prompt: "Crispy on the outside. Melting on the inside. Made with ingredients you can actually pronounce. This isn't just food — this is the reason your taste buds exist.",
    },
    {
      label: "🌍 Documentary",
      prompt: "Deep beneath the Amazon rainforest, a species undiscovered for over a century has been found alive. What scientists saw next rewrote everything we thought we knew.",
    },
    {
      label: "💪 Gym Hype",
      prompt: "Nobody remembers the days you stayed comfortable. They remember the days you pushed past every limit. Get up. Show up. Go make it count.",
    },
    {
      label: "🎓 E-Learning",
      prompt: "In this lesson, we'll break down exactly how photosynthesis works — step by step, in plain English. By the end, you'll be able to explain it to anyone. Let's get started.",
    },
    {
      label: "🎙️ Podcast Intro",
      prompt: "Welcome back to another episode. I'm your host, and today we're sitting down with someone who's been quietly changing the way we think about productivity, creativity, and what it actually means to do your best work.",
    },
  ],
  image: [
    {
      label: "🌆 Neon Tokyo",
      prompt: "Aerial cinematic view of neon-lit Tokyo streets at 2AM, rain-soaked roads reflecting purple and pink signs, fog rolling between skyscrapers, 8K ultra-detailed",
    },
    {
      label: "🧬 DNA City",
      prompt: "Futuristic megacity built inside a giant DNA double helix structure, bioluminescent plants growing on glass platforms, god-ray lighting, hyperrealistic, 4K",
    },
    {
      label: "🌊 Underwater Palace",
      prompt: "Ancient Greek marble palace submerged deep underwater, rays of turquoise light filtering through broken columns, colorful fish swimming through archways, cinematic",
    },
    {
      label: "🐺 Arctic Wolf",
      prompt: "Majestic white arctic wolf standing on a frozen glacier at golden hour, breath visible in cold air, fur detail perfect, National Geographic photography style",
    },
    {
      label: "🍄 Mushroom Forest",
      prompt: "Enchanted forest of giant glowing mushrooms at night, tiny fairy lights between the caps, a small wooden cottage with warm amber windows, mist on the ground, fantasy art",
    },
    {
      label: "🤖 Robot Samurai",
      prompt: "Chrome and obsidian samurai robot standing in a burning feudal Japanese village at dusk, katana drawn, sparks flying, cinematic wide shot, ultra-detailed 8K",
    },
    {
      label: "🪐 Alien Sunset",
      prompt: "Double sunset on a lush alien planet with purple sky, two suns on the horizon, towering crystalline rock formations, exotic red foliage, cinematic wide angle",
    },
    {
      label: "🏛️ Abandoned Library",
      prompt: "Centuries-old abandoned gothic library, floor-to-ceiling bookshelves collapsing, vines growing through broken stained glass windows, golden dust in the air, dramatic lighting",
    },
    {
      label: "👁️ Galaxy Portrait",
      prompt: "Ultra close-up portrait of a woman's face, galaxy and nebula reflected in her eye, single tear rolling down her cheek, dark background, hyper-realistic studio lighting",
    },
    {
      label: "🐉 Ice Dragon",
      prompt: "Colossal ice dragon emerging from a frozen tundra storm, wings spanning the entire sky, lightning crackling around its horns, blizzard below, epic fantasy cinematic",
    },
    {
      label: "☕ Café Morning",
      prompt: "Cozy Parisian corner café on a rainy morning, steaming coffee on a marble table, raindrops on the window, soft warm bokeh lights, film photography aesthetic",
    },
    {
      label: "🔬 Nano World",
      prompt: "Microscopic world of human blood cells rendered as a vibrant alien city, red platelets glowing, white cells as skyscrapers, hyper-detailed scientific illustration",
    },
    {
      label: "👗 Fashion Portrait",
      prompt: "High-fashion editorial portrait of a woman in a flowing silk gown, dramatic side lighting, black marble background, Vogue magazine style, sharp focus, ultra-detailed 4K",
    },
    {
      label: "🏠 Interior Design",
      prompt: "Luxury minimalist living room at golden hour, floor-to-ceiling windows overlooking a forest, warm oak furniture, cream linen sofas, architectural digest photography style",
    },
    {
      label: "🍽️ Food Photography",
      prompt: "Overhead flat lay of a rustic Italian pasta dish, fresh basil leaves, parmesan shavings, olive oil drizzle on weathered wood surface, warm natural light, food magazine style",
    },
  ],
  video: [
    {
      label: "🌆 Neon Tokyo",
      prompt: "Slow cinematic aerial drone descending into neon-lit Tokyo streets at midnight, rain puddles reflecting signs, pedestrians with umbrellas, ultra-detailed 4K",
    },
    {
      label: "🌋 Volcano Eruption",
      prompt: "Dramatic wide-angle shot of a volcano erupting at night, massive lava flows streaming down dark mountainside, glowing orange against pitch black sky, slow motion",
    },
    {
      label: "🦋 Forest Awakening",
      prompt: "Time-lapse of a misty forest awakening at dawn, sunbeams cutting through ancient trees, butterflies emerging from chrysalises, dew drops on spider webs, ethereal",
    },
    {
      label: "🚀 Space Launch",
      prompt: "Cinematic rocket launch at dusk, enormous plume of fire and smoke billowing outward, rocket climbing into deep orange sky leaving a white streak, slow motion dramatic",
    },
    {
      label: "🌊 Bioluminescent Bay",
      prompt: "Drone flying low over a bioluminescent ocean bay at night, each wave crashing in electric blue light, stars reflected on the water surface, magical and cinematic",
    },
    {
      label: "🏙️ City Timelapse",
      prompt: "Epic city timelapse from rooftop at sunset to midnight — clouds racing, golden hour melting into blue hour, lights flickering on across the entire skyline, 4K",
    },
    {
      label: "🐋 Deep Ocean",
      prompt: "Cinematic deep ocean dive, a massive blue whale gliding silently through shafts of light, schools of silver fish parting around it, haunting and beautiful",
    },
    {
      label: "❄️ Snowstorm Walk",
      prompt: "Single figure walking through a heavy blizzard in slow motion, wind-driven snow swirling dramatically, the silhouette barely visible, cinematic and atmospheric",
    },
    {
      label: "🌸 Petal Storm",
      prompt: "Thousands of cherry blossom petals swirling in slow motion against a pale sky, a lone figure standing in the centre with eyes closed, soft diffused sunlight, dreamy",
    },
    {
      label: "⚡ Supercell Storm",
      prompt: "Timelapse of a massive rotating supercell thunderstorm forming over flat plains, lightning striking in every direction, dark teal and purple sky, cinematic wide shot",
    },
    {
      label: "🧍 Street Story",
      prompt: "Slow motion close-up of a street musician playing violin in the rain, water droplets catching the light, blurred city traffic in the background, emotional and cinematic",
    },
    {
      label: "📦 Product Showcase",
      prompt: "Cinematic 360-degree rotation of a luxury perfume bottle on a reflective black surface, dramatic spotlight, smoke wisps curling around the base, ultra-detailed product photography style",
    },
    {
      label: "🌀 Motion Art",
      prompt: "Abstract fluid simulation of electric blue and gold ink dissolving in slow motion, swirling vortex patterns, dark background, macro lens, hypnotic and cinematic",
    },
  ],
};

// ─── Component ────────────────────────────────────────────────────────────────

const CreateAIContentClient: React.FC = () => {
  // ── Theme
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('cac-theme') === 'dark';
  });

  useEffect(() => {
    const theme = darkMode ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("cac-theme", theme);
  }, [darkMode]);

  // ── Auth
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  // ── Studio shell (presentation only) ──
  const [authCreditBalance, setAuthCreditBalance] = useState<number | null>(null);
  const [studioSidebarOpen, setStudioSidebarOpen] = useState(false);
  const [studioHistoryLoaded, setStudioHistoryLoaded] = useState<Record<Tab, boolean>>({
    voice: false, image: false, video: false,
  });
  const [isPageLoading, setIsPageLoading] = useState(true);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSuccess, setLoginSuccess] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [showVoiceToVideoModal, setShowVoiceToVideoModal] = useState(false);
  const [voiceHistory, setVoiceHistory] = useState<{id: number; audioPath: string; presignedUrl?: string; createdAt: string}[]>([]);
  const [voiceHistoryAccessDenied, setVoiceHistoryAccessDenied] = useState(false);
  const [showVoiceHistory, setShowVoiceHistory] = useState(false);
  const [voiceHistoryLoading, setVoiceHistoryLoading] = useState(false);

  // ── Active tab
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    if (typeof window === 'undefined') return 'image';
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab === 'voice' || tab === 'image' || tab === 'video') return tab;
    return 'image';
  });

  // Pre-fill prompt + video settings from micro-tool page redirects
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const text = params.get('text');
    if (text) setPrompt(decodeURIComponent(text));
    const duration = params.get('duration');
    if (duration) setVideoDuration(Number(duration));
    const aspect = params.get('aspect');
    if (aspect) setVideoAspectRatio(aspect);
    const model = params.get('model');
    if (model) setSelectedVideoModel(model);
  }, []);

  // Restore img2img file from sessionStorage if coming from ai-image-generation
  useEffect(() => {
    try {
      const preview = sessionStorage.getItem('cac_img2img_preview');
      const name = sessionStorage.getItem('cac_img2img_name');
      const type = sessionStorage.getItem('cac_img2img_type');
      if (preview && name && type) {
        sessionStorage.removeItem('cac_img2img_preview');
        sessionStorage.removeItem('cac_img2img_name');
        sessionStorage.removeItem('cac_img2img_type');
        fetch(preview)
          .then(r => r.blob())
          .then(blob => {
            const file = new File([blob], name, { type });
            setInputImageFile(file);
            setInputImagePreview(preview);
            setImageGenMode('image');
          });
      }
    } catch {}
  }, []);

  // Restore video image from sessionStorage if coming from ai-video-generation
  useEffect(() => {
    try {
      const preview = sessionStorage.getItem('cac_video_img_preview');
      const name = sessionStorage.getItem('cac_video_img_name');
      const type = sessionStorage.getItem('cac_video_img_type');
      if (preview && name && type) {
        sessionStorage.removeItem('cac_video_img_preview');
        sessionStorage.removeItem('cac_video_img_name');
        sessionStorage.removeItem('cac_video_img_type');
        fetch(preview)
          .then(r => r.blob())
          .then(blob => {
            const file = new File([blob], name, { type });
            setVideoInputFile(file);
            setVideoInputPreview(preview);
            setVideoGenMode('image');
          });
      }
    } catch {}
  }, []);

  // ── Shared prompt
  const [prompt, setPrompt] = useState("");

  // ── Error
  const [error, setError] = useState<string | null>(null);

  // ─────────────────── VOICE STATE ────────────────────────────────────────
  const [voices, setVoices] = useState<Voice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<Voice | null>(null);
  const [filterLanguage, setFilterLanguage] = useState("");
  const [filterGender, setFilterGender] = useState("");
  const debouncedLanguage = useDebounce(filterLanguage, 300);
  const debouncedGender = useDebounce(filterGender, 300);  
  const [uniqueLanguages, setUniqueLanguages] = useState<string[]>([]);
  const [uniqueGenders, setUniqueGenders] = useState<string[]>([]);
  const [ttsUsage, setTtsUsage] = useState<TtsUsage | null>(null);
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);
  const [generatedAudio, setGeneratedAudio] = useState<string | null>(null);
  const [playingDemo, setPlayingDemo] = useState<string | null>(null);
  const demoAudioRef = useRef<HTMLAudioElement | null>(null);
  const [voiceSpeed, setVoiceSpeed] = useState(1.0);
  const [selectedVoiceProvider, setSelectedVoiceProvider] = useState<"GOOGLE" | "OPENAI" | "AZURE">("GOOGLE");
  const [externalVoices, setExternalVoices] = useState<Voice[]>([]);

  // ─────────────────── IMAGE STATE ────────────────────────────────────────
  const [imageUsage, setImageUsage] = useState<ImageUsage | null>(null);
  const [selectedImageModel, setSelectedImageModel] = useState("NANO_BANANA_3");
  const [imageSize, setImageSize] = useState("square");
  const [imageQuality, setImageQuality] = useState("2k");
  /*const [imageStyle, setImageStyle] = useState("realistic");*/
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [generatedImages, setGeneratedImages] = useState<GeneratedImage[]>([]);
  const [currentImageJob, setCurrentImageJob] = useState<{
    id: number;
    status: string;
    imagePath?: string;
    prompt?: string;
    errorMessage?: string;
  } | null>(null);
  const imagePollingRef = useRef<NodeJS.Timeout | null>(null);
  const imageUsageRef = useRef<ImageUsage | null>(null);
  const [imageGenMode, setImageGenMode] = useState<'text' | 'image' | 'carousel'>('text');
  const [inputImageFile, setInputImageFile] = useState<File | null>(null);
  const [inputImagePreview, setInputImagePreview] = useState<string | null>(null);
  const inputImageRef = useRef<HTMLInputElement>(null);
  const [imageHistory, setImageHistory] = useState<GeneratedImage[]>([]);
  const [showImageHistory, setShowImageHistory] = useState(false);
  const [imageHistoryLoading, setImageHistoryLoading] = useState(false);
  // ─────────────────── CAROUSEL STATE ────────────────────────────────────────
  const [carouselPrompts, setCarouselPrompts] = useState<[string, string, string]>(["", "", ""]);
  const [carouselFiles, setCarouselFiles] = useState<[File | null, File | null, File | null]>([null, null, null]);
  const [carouselPreviews, setCarouselPreviews] = useState<[string | null, string | null, string | null]>([null, null, null]);
  const [carouselImages, setCarouselImages] = useState<(GeneratedImage | null)[]>([null, null, null]);
  const [carouselProgress, setCarouselProgress] = useState<number>(0);
  const [carouselError, setCarouselError] = useState<string | null>(null); // may accumulate multiple slide errors
  const [carouselSlide, setCarouselSlide] = useState<number>(0);
  const [isGeneratingCarousel, setIsGeneratingCarousel] = useState(false);
  const carouselInputRef0 = useRef<HTMLInputElement>(null);
  const carouselInputRef1 = useRef<HTMLInputElement>(null);
  const carouselInputRef2 = useRef<HTMLInputElement>(null);
  const carouselInputRefs = [carouselInputRef0, carouselInputRef1, carouselInputRef2];
  const [carouselSharedFile, setCarouselSharedFile] = useState<File | null>(null);
  const [carouselSharedPreview, setCarouselSharedPreview] = useState<string | null>(null);
  const [carouselUseSharedImage, setCarouselUseSharedImage] = useState(false);
  const carouselSharedInputRef = useRef<HTMLInputElement>(null);

  // ─────────────────── VIDEO STATE ────────────────────────────────────────
  const [videoCredits, setVideoCredits] = useState<VideoCredits | null>(null);
  const [videoModels, setVideoModels] = useState<any[]>([]);
  const [selectedVideoModel, setSelectedVideoModel] = useState("wan2.5");
  const [videoDuration, setVideoDuration] = useState(5);
  const [videoAspectRatio, setVideoAspectRatio] = useState("16:9");
  const [videoResolution, setVideoResolution] = useState("480p");
  const [prevVideoModel, setPrevVideoModel] = useState("wan2.5");
  const [videoAudioEnabled, setVideoAudioEnabled] = useState(false);
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [currentVideoJob, setCurrentVideoJob] = useState<VideoJob | null>(null);
  const videoPollingRef = useRef<NodeJS.Timeout | null>(null);
  const [showFreeVideoModal, setShowFreeVideoModal] = useState(false);
  const [showImageUpgradeModal, setShowImageUpgradeModal] = useState(false);
  const [pendingImageGenerate, setPendingImageGenerate] = useState(false);
  const [videoFromImageUrl, setVideoFromImageUrl] = useState<string | null>(null);
  const videoFromImageRef = useRef<HTMLInputElement>(null);
  const [videoGenMode, setVideoGenMode] = useState<'text' | 'image'>('text');
  const [videoInputFile, setVideoInputFile] = useState<File | null>(null);
  const [videoInputPreview, setVideoInputPreview] = useState<string | null>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  // Auto-set resolution + duration when model changes — using the same
  // per-model defaults the picker prices against (defaultVideoResolution /
  // defaultVideoDuration), so a model's listed price matches its selected state.
useEffect(() => {
  setVideoResolution(defaultVideoResolution(selectedVideoModel));
  setVideoDuration(defaultVideoDuration(selectedVideoModel));
}, [selectedVideoModel]);

// Dynamic duration options per model
const VIDEO_DURATION_OPTIONS = useMemo(() => {
  const id = selectedVideoModel?.toUpperCase() || "";
  const isVeo    = id === "VEO_3_1" || id === "VEO_3_1_FAST";
  const isHailuo = id === "HAILUO_02_PRO";
  const isKling30 = id === "KLING_3_0_PRO";
  const isLuma   = id === "LUMA_RAY_3_1";
  const isCosmos = id === "COSMOS_PREDICT_2_5";
  if (isVeo)     return [{ value: 4, label: "4s" }, { value: 8, label: "8s" }, { value: 20, label: "20s" }, { value: 30, label: "30s" }];
  if (isHailuo)  return [{ value: 6, label: "6s" }, { value: 10, label: "10s" }];
  if (isKling30) return [{ value: 3, label: "3s" }, { value: 5, label: "5s" }, { value: 8, label: "8s" }, { value: 10, label: "10s" }, { value: 15, label: "15s" }];
  if (isLuma)    return [{ value: 5, label: "5s" }, { value: 9, label: "9s" }];
  if (isCosmos)  return [{ value: 5, label: "5s" }];
  return [{ value: 5, label: "5s" }, { value: 10, label: "10s" }];
}, [selectedVideoModel]);

  const resultRef = useRef<HTMLDivElement>(null);

  const [demoImages, setDemoImages] = useState<string[]>([]);
  const [demoVideos, setDemoVideos] = useState<string[]>([]);
  const [videoHistory, setVideoHistory] = useState<VideoJob[]>([]);
  const [showVideoHistory, setShowVideoHistory] = useState(false);
  const [videoHistoryLoading, setVideoHistoryLoading] = useState(false);
  // ─────────────────── AUTH ────────────────────────────────────────────────

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      setIsPageLoading(false);
      return;
    }
    axios
      .get(`${API_BASE_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        const parts = (res.data.name || "").trim().split(" ");
        setUserProfile({
          email: res.data.email || "",
          firstName: parts[0] || "",
          lastName: parts.slice(1).join(" "),
          picture: res.data.picture || null,
          googleAuth: res.data.googleAuth || false,
          role: res.data.role || "BASIC",
        });
        setAuthCreditBalance(
          typeof res.data.creditBalance === "number" ? res.data.creditBalance : null
        );
        setIsLoggedIn(true);
      })
      .catch(() => {
        localStorage.removeItem("token");
      })
      .finally(() => setIsPageLoading(false));
  }, []);

  const handleLogin = async (email: string, password: string) => {
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const res = await axios.post(`${API_BASE_URL}/auth/login`, {
        email,
        password,
      });
      localStorage.setItem("token", res.data.token);
      const meRes = await axios.get(`${API_BASE_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${res.data.token}` },
      });
      const parts = (meRes.data.name || "").trim().split(" ");
      setUserProfile({
        email: meRes.data.email,
        firstName: parts[0],
        lastName: parts.slice(1).join(" "),
        picture: meRes.data.picture || null,
        googleAuth: meRes.data.googleAuth || false,
        role: meRes.data.role || "BASIC",
      });
      setAuthCreditBalance(
        typeof meRes.data.creditBalance === "number" ? meRes.data.creditBalance : null
      );
      setIsLoggedIn(true);
      setShowLoginModal(false);
    } catch (err: any) {
      setLoginError(
        err.response?.data?.message || "Login failed. Check credentials."
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogin = useCallback(async (credentialResponse: any) => {
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const res = await axios.post(`${API_BASE_URL}/auth/google`, {
        token: credentialResponse.credential,
      });
      localStorage.setItem("token", res.data.token);
      setTimeout(async () => {
        const meRes = await axios.get(`${API_BASE_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${res.data.token}` },
        });
        const parts = (meRes.data.name || "").trim().split(" ");
        setUserProfile({
          email: meRes.data.email,
          firstName: parts[0],
          lastName: parts.slice(1).join(" "),
          picture: meRes.data.picture || null,
          googleAuth: true,
          role: meRes.data.role || "BASIC",
        });
        setAuthCreditBalance(
          typeof meRes.data.creditBalance === "number" ? meRes.data.creditBalance : null
        );
        setIsLoggedIn(true);
        setShowLoginModal(false);
        setIsLoggingIn(false);
      }, 1000);
    } catch (err: any) {
      setIsLoggingIn(false);
      setLoginError(err.response?.data?.message || "Google login failed.");
    }
  }, []);

  useEffect(() => {
    if (!showLoginModal) return;
    const timer = setTimeout(() => {
      const init = () => {
        if (window.google?.accounts) {
          window.google.accounts.id.initialize({
            client_id: "397321320139-tpd310sq9j8rdngqd9kdmhgegco52b3g.apps.googleusercontent.com",
            callback: handleGoogleLogin,
          });
          const el = document.getElementById("cac-google-btn");
          if (el) window.google.accounts.id.renderButton(el, { theme: "outline", size: "large", width: 300 });
        } else setTimeout(init, 100);
      };
      init();
    }, 50); // defer off the interaction frame
    return () => clearTimeout(timer);
  }, [showLoginModal, handleGoogleLogin]);

  // ─────────────────── DATA FETCH ───────────────────────────────────────────

  useEffect(() => {
    if (activeTab !== 'voice') return;
    // Fetch only metadata for filter dropdowns
    fetch(`${API_BASE_URL}/api/ai-voices/get-all-voices`)
      .then((r) => r.json())
      .then((data: Voice[]) => {
        const langs = [...new Set(data.map((v) => v.language))];
        const genders = [...new Set(data.map((v) => v.gender))];
        setUniqueLanguages(langs as string[]);
        setUniqueGenders(genders as string[]);
        // Also pre-populate voices so the list isn't empty on first load
        setVoices(data);
      })
      .catch(() => {});
  }, [activeTab]);

  // REPLACE your existing isLoggedIn useEffect with this:
  useEffect(() => {
    if (!isLoggedIn) return;
    const token = localStorage.getItem("token");
    const h = { Authorization: `Bearer ${token}` };
  
    // Fire immediately — user needs credit balance right away
    fetch(`${API_BASE_URL}/api/sole-image-gen/usage`, { headers: h })
      .then((r) => r.json())
      .then((data) => { setImageUsage(data); imageUsageRef.current = data; })
      .catch(() => {});
  
    // Defer everything else by 2.5 seconds
    const deferTimer = setTimeout(() => {
      fetch(`${API_BASE_URL}/api/sole-tts/usage`, { headers: h })
        .then((r) => r.json()).then(setTtsUsage).catch(() => {});
    
      Promise.all([
        axios.get(`${API_BASE_URL}/api/video-gen/models`, { headers: h }),
        axios.get(`${API_BASE_URL}/api/video-gen/credits`, { headers: h }),
      ])
        .then(([mRes, cRes]) => {
          setVideoModels(mRes.data.models || []);
          setVideoCredits(cRes.data);
          const wan = (mRes.data.models || []).find((m: any) =>
            m.id.toLowerCase().includes("wan")
          );
          if (wan) setSelectedVideoModel(wan.id);
        })
        .catch((err) => {
          if (err.response?.status === 402) {
            setVideoCredits({
              balance: 0, planType: "FREE",
              expiresAt: "N/A", creditCosts: [], freeVideoUsed: false,
            });
          }
        });
    }, 2500);
  
    return () => clearTimeout(deferTimer);
  }, [isLoggedIn]);

  useEffect(() => {
    if (selectedVoiceProvider !== "GOOGLE") {
      setVoices([]);
      return;
    }
    let url = `${API_BASE_URL}/api/ai-voices/get-all-voices`;
    if (debouncedLanguage && debouncedGender)
      url = `${API_BASE_URL}/api/ai-voices/voices-by-language-and-gender?language=${encodeURIComponent(debouncedLanguage)}&gender=${encodeURIComponent(debouncedGender)}`;
    else if (debouncedLanguage)
      url = `${API_BASE_URL}/api/ai-voices/voices-by-language?language=${encodeURIComponent(debouncedLanguage)}`;
    else if (debouncedGender)
      url = `${API_BASE_URL}/api/ai-voices/voices-by-gender?gender=${encodeURIComponent(debouncedGender)}`;
    const token = localStorage.getItem("token");
    const opts = token ? { headers: { Authorization: `Bearer ${token}` } } : undefined;
    fetch(url, opts)
      .then((r) => r.json())
      .then(setVoices)
      .catch(() => {});
  }, [debouncedLanguage, debouncedGender, selectedVoiceProvider]);

  useEffect(() => {
    if (selectedVoiceProvider === "GOOGLE") return;
    const token = localStorage.getItem("token");
    fetch(
      `${API_BASE_URL}/api/ai-voices/external-voices?provider=${selectedVoiceProvider}`,
      token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
    )
      .then((r) => r.json())
      .then(setExternalVoices)
      .catch(() => {});
  }, [selectedVoiceProvider]);

  // Cleanup
  useEffect(
    () => () => {
      if (imagePollingRef.current) clearInterval(imagePollingRef.current);
      if (videoPollingRef.current) clearInterval(videoPollingRef.current);
      if (demoAudioRef.current) demoAudioRef.current.pause();
    },
    []
  );

  // Images fetch — add .slice(0, 10)
  useEffect(() => {
    fetch(`${API_BASE_URL}/api/public/gallery/images`)
      .then(r => r.json())
      .then((paths: string[]) => setDemoImages(
        paths.slice(0, 10).map(p => `${CDN_URL}/${p}`)  // ← add slice
      ))
      .catch(() => {});
  }, []);

  // Videos fetch — add .slice(0, 10)
  useEffect(() => {
    fetch(`${API_BASE_URL}/api/public/gallery/videos`)
      .then(r => r.json())
      .then((paths: string[]) => setDemoVideos(
        paths.slice(0, 10).map(p => `${CDN_URL}/${p}`)  // ← add slice
      ))
      .catch(() => {});
  }, []); 

  // ─────────────────── VOICE ACTIONS ───────────────────────────────────────

  const handlePlayDemo = (voice: Voice) => {
    const voiceId = `${voice.voiceName}-${voice.voiceStyle || "default"}`;
    if (demoAudioRef.current) {
      demoAudioRef.current.pause();
      demoAudioRef.current.currentTime = 0;
    }
    if (playingDemo === voiceId) {
      setPlayingDemo(null);
      return;
    }
    let demoUrl: string;
    if (voice.provider === "AZURE") {
      demoUrl = `${CDN_URL}/AiVoicesDemo/Azure/${voice.gender.toUpperCase()}/${voice.humanName}.mp3`;
    } else {
      const genderFolder = voice.gender.toUpperCase();
      const languageFolder = voice.language
        .replace(/\s*\(.*?\)\s*/g, "")
        .trim()
        .replace(/\s+/g, "%20");
      const demoFileName = voice.voiceStyle
        ? `${voice.humanName?.split("-")[0] || voice.voiceName}-${voice.voiceStyle.charAt(0).toUpperCase() + voice.voiceStyle.slice(1)}.mp3`
        : `${voice.humanName || voice.voiceName}.mp3`;
      demoUrl = `${CDN_URL}/AiVoicesDemo/${languageFolder}/${genderFolder}/${demoFileName}`;
    }
    const audio = new Audio(demoUrl);
    audio.playbackRate = voiceSpeed;
    audio.play().catch(() => setPlayingDemo(null));
    audio.onended = () => setPlayingDemo(null);
    audio.onerror = () => setPlayingDemo(null);
    demoAudioRef.current = audio;
    setPlayingDemo(voiceId);
  };

  const handleGenerateVoice = async () => {
    if (!isLoggedIn) {
      setShowLoginModal(true);
      return;
    }
    if (!prompt.trim() || !selectedVoice) {
      setError("Please enter text and select a voice.");
      return;
    }
    const maxChars = ttsUsage?.maxCharsPerRequest || 80;
    if (prompt.length > maxChars) {
      setError(`Text exceeds ${maxChars} characters limit.`);
      return;
    }
    if (ttsUsage) {
        const remaining = (ttsUsage.voiceCharsLimit ?? 0) - (ttsUsage.voiceCharsUsed ?? 0);
        if (prompt.length > remaining) {
          setError(`Only ${remaining} voice characters remaining this month.`);
          return;
        }
      }
    setIsGeneratingVoice(true);
    setError(null);
    setGeneratedAudio(null);
    try {
      const isExternal = selectedVoiceProvider !== "GOOGLE";
      const body = isExternal
        ? {
            text: prompt,
            voiceId: selectedVoice.voiceId || selectedVoice.voiceName,
            provider: selectedVoiceProvider,
            speed: voiceSpeed,
          }
        : {
            text: prompt,
            voiceName: selectedVoice.voiceName,
            languageCode: selectedVoice.languageCode,
            speed: voiceSpeed,
          };
      const endpoint = isExternal
        ? `${API_BASE_URL}/api/sole-tts/generate-external`
        : `${API_BASE_URL}/api/sole-tts/generate`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setGeneratedAudio(`${CDN_URL}/${data.audioPath}`);
      setShowVoiceToVideoModal(true);
      window.dispatchEvent(new Event('creditsUpdated'));
      setTimeout(() => {
        resultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 150);      
      // Refresh usage
      fetch(`${API_BASE_URL}/api/sole-tts/usage`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      })
        .then((r) => r.json())
        .then(setTtsUsage)
        .catch(() => {});
    } catch (err: any) {
      setError(err.message || "Voice generation failed.");
    } finally {
      setIsGeneratingVoice(false);
    }
  };

  // ─────────────────── IMAGE ACTIONS ───────────────────────────────────────

  const startImagePolling = useCallback((jobId: number) => {
    if (imagePollingRef.current) clearInterval(imagePollingRef.current);
    imagePollingRef.current = setInterval(async () => {
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/sole-image-gen/status/${jobId}`,
          {
            headers: {
              Authorization: `Bearer ${localStorage.getItem("token")}`,
            },
          }
        );
        if (!res.ok) return;
        const job = await res.json();
        setCurrentImageJob(job);
        if (job.status === "COMPLETED" || job.status === "FAILED") {
          clearInterval(imagePollingRef.current!);
          imagePollingRef.current = null;
          if (job.status === "COMPLETED" && job.imagePath) {
           setGeneratedImages([
              {
                id: job.id,
                imagePath: job.imagePath,
                prompt: job.prompt || "",
                resolution: job.resolution || "1024x1024",
                createdAt: job.createdAt,
              },
            ]);
            window.dispatchEvent(new Event('creditsUpdated'));
            setTimeout(() => {
              resultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            }, 150);            
            // Refresh usage
            const tok = localStorage.getItem("token");
            fetch(`${API_BASE_URL}/api/sole-image-gen/usage`, {
              headers: { Authorization: `Bearer ${tok}` },
            }).then((r) => r.json()).then(setImageUsage).catch(() => {});
            fetch(`${API_BASE_URL}/api/sole-image-gen/history`, {
              headers: { Authorization: `Bearer ${tok}` },
            }).then((r) => r.json()).then(setImageHistory).catch(() => {});
          }
          setIsGeneratingImage(false);
        }
      } catch {}
    }, 3000);
  }, []);

  const handleGenerateImage = async (skipUpgradeCheck = false) => {
    if (!isLoggedIn) {
      setShowLoginModal(true);
      return;
    }
    const planType = imageUsageRef.current?.planType ?? imageUsage?.planType ?? "FREE";
    const currentlyFreeUser = planType === "FREE";
    // Free plan has no image credits — every model needs a paid plan or top-up.
    if (currentlyFreeUser && !skipUpgradeCheck) {
      setShowImageUpgradeModal(true);
      return;
    }
    if (!prompt.trim()) {
      setError("Please describe your image.");
      return;
    }
    if (imageGenMode === 'image' && !inputImageFile) {
      setError("Please upload a reference image for image-to-image generation.");
      return;
    }
    const modelKey = selectedImageModel.toUpperCase().replace(/-/g, "_");
    const cost = getImageCreditCost(modelKey, imageSize, imageQuality);
    if (imageUsage && imageUsage.balance < cost) {
      setError(`Not enough credits. Need ${cost}, have ${imageUsage.balance}.`);
      return;
    }
    setIsGeneratingImage(true);
    setError(null);
    setGeneratedImages([]);
    setCurrentImageJob(null);
    try {
      const enhancedPrompt = prompt;

      let res: Response;

      if (imageGenMode === 'image' && inputImageFile) {
        const formData = new FormData();
        formData.append('prompt', enhancedPrompt);
        formData.append('negativePrompt', 'blurry, low quality, distorted');
        formData.append('model', selectedImageModel);
        formData.append('size', imageSize);
        formData.append('quality', imageQuality);
        formData.append('resolution', imageQuality);
        formData.append('image', inputImageFile);
        res = await fetch(`${API_BASE_URL}/api/sole-image-gen/generate-async`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
          body: formData,
        });
      } else {
        res = await fetch(`${API_BASE_URL}/api/sole-image-gen/generate-async`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
          body: JSON.stringify({
            prompt: enhancedPrompt,
            negativePrompt: "blurry, low quality, distorted",
            model: selectedImageModel,
            size: imageSize,
            quality: imageQuality,
            resolution: imageQuality,
          }),
        });
      }

      if (!res.ok) throw new Error(await res.text());
      const { jobId } = await res.json();
      setCurrentImageJob({ id: jobId, status: "PENDING" });
      startImagePolling(jobId);
    } catch (err: any) {
      setError(err.message?.includes("Unexpected error")
        ? "The AI model ran into an issue — please try again. Your credits were not charged."
        : err.message || "The AI model ran into an issue — please try again.");
      setIsGeneratingImage(false);
    }
  };

  const handleGenerateCarousel = async () => {
    if (!isLoggedIn) { setShowLoginModal(true); return; }
    const filledCount = carouselPrompts.filter(p => p.trim()).length;
    if (filledCount < 2) {
      setCarouselError("Please fill at least 2 slide prompts.");
      return;
    }
    const modelKey = selectedImageModel.toUpperCase().replace(/-/g, "_");
    const costPerSlide = getImageCreditCost(modelKey, imageSize, imageQuality);
    const totalCost = costPerSlide * filledCount;
    if (imageUsage && imageUsage.balance < totalCost) {
      setCarouselError(`Not enough credits. Need ${totalCost} (${costPerSlide}cr × ${filledCount} slides), have ${imageUsage.balance}.`);
      return;
    }

    setIsGeneratingCarousel(true);
    setCarouselError(null);
    setCarouselImages([null, null, null]);
    setCarouselProgress(0);

    const pollJob = (jobId: number): Promise<GeneratedImage> => new Promise((resolve, reject) => {
      const interval = setInterval(async () => {
        try {
          const res = await fetch(`${API_BASE_URL}/api/sole-image-gen/status/${jobId}`, {
            headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
          });
          if (!res.ok) return;
          const job = await res.json();
          if (job.status === "COMPLETED" && job.imagePath) {
            clearInterval(interval);
            resolve({ id: job.id, imagePath: job.imagePath, prompt: job.prompt || "", resolution: job.resolution || "1024x1024", createdAt: job.createdAt });
          } else if (job.status === "FAILED") {
            clearInterval(interval);
            reject(new Error(job.errorMessage || "Slide generation failed. Credits refunded."));
          }
        } catch (e) { clearInterval(interval); reject(e); }
      }, 3000);
    });

    try {
      for (let i = 0; i < 3; i++) {
        const slidePrompt = carouselPrompts[i]?.trim();
        if (!slidePrompt) continue;
        setCarouselProgress(i + 1);

        const enhancedPrompt = slidePrompt;
        const slideFile = carouselUseSharedImage ? carouselSharedFile : carouselFiles[i];
        let res: Response;

        if (slideFile) {
          const formData = new FormData();
          formData.append('prompt', enhancedPrompt);
          formData.append('negativePrompt', 'blurry, low quality, distorted');
          formData.append('model', selectedImageModel);
          formData.append('size', imageSize);
          formData.append('quality', imageQuality);
          formData.append('resolution', imageQuality);
          formData.append('image', slideFile);
          res = await fetch(`${API_BASE_URL}/api/sole-image-gen/generate-async`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
            body: formData,
          });
        } else {
          res = await fetch(`${API_BASE_URL}/api/sole-image-gen/generate-async`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` },
            body: JSON.stringify({ prompt: enhancedPrompt, negativePrompt: "blurry, low quality, distorted", model: selectedImageModel, size: imageSize, quality: imageQuality, resolution: imageQuality }),
          });
        }

        if (!res.ok) {
          const errText = await res.text();
          setCarouselImages(prev => {
            const next = [...prev] as (GeneratedImage | null)[];
            next[i] = { id: -1, imagePath: '', prompt: `Slide ${i + 1} failed: ${errText}`, resolution: '', createdAt: '' };
            return next;
          });
          continue;
        }
        const { jobId } = await res.json();
        try {
          const generated = await pollJob(jobId);
          setCarouselImages(prev => { const next = [...prev] as (GeneratedImage | null)[]; next[i] = generated; return next; });
        } catch (slideErr: any) {
          setCarouselImages(prev => {
            const next = [...prev] as (GeneratedImage | null)[];
            next[i] = null;
            return next;
          });
          setCarouselError(prev => {
            const msg = `Slide ${i + 1} failed — credits refunded.`;
            return prev ? `${prev} ${msg}` : msg;
          });
        }
      }

      window.dispatchEvent(new Event('creditsUpdated'));
      const tok = localStorage.getItem("token");
      fetch(`${API_BASE_URL}/api/sole-image-gen/usage`, { headers: { Authorization: `Bearer ${tok}` } })
        .then(r => r.json()).then(setImageUsage).catch(() => {});
      fetch(`${API_BASE_URL}/api/sole-image-gen/history`, { headers: { Authorization: `Bearer ${tok}` } })
        .then(r => r.json()).then(setImageHistory).catch(() => {});
      setCarouselSlide(0);
      setTimeout(() => { resultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, 150);
    } catch (err: any) {
      setCarouselError(err.message || "Carousel generation failed.");
    } finally {
      setIsGeneratingCarousel(false);
      setCarouselProgress(0);
    }
  };

  // ─────────────────── VIDEO ACTIONS ───────────────────────────────────────

  const startVideoPolling = useCallback((falRequestId: string) => {
    if (videoPollingRef.current) clearInterval(videoPollingRef.current);
    videoPollingRef.current = setInterval(async () => {
      try {
        const token = localStorage.getItem("token");
        const res = await axios.get(
          `${API_BASE_URL}/api/video-gen/status/${falRequestId}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const job: VideoJob = res.data;
        setCurrentVideoJob(job);
        if (job.status === "COMPLETED" || job.status === "FAILED") {
          clearInterval(videoPollingRef.current!);
          videoPollingRef.current = null;
        setIsGeneratingVideo(false);
          setVideoFromImageUrl(null);
          setVideoInputFile(null);
          setVideoInputPreview(null);
          setVideoGenMode('text');
          window.dispatchEvent(new Event('creditsUpdated'));
          // Refresh credits
          axios
            .get(`${API_BASE_URL}/api/video-gen/credits`, {
              headers: { Authorization: `Bearer ${token}` },
            })
            .then((r) => setVideoCredits(r.data))
            .catch(() => {});
            setTimeout(() => {
              resultRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            }, 150);            
        }
      } catch {}
    }, 5000);
  }, []);

  const handleGenerateVideo = async () => {
    if (!isLoggedIn) {
      setShowLoginModal(true);
      return;
    }
    if (!prompt.trim()) {
      setError("Please describe your video.");
      return;
    }
    // Validate image-to-video requirements
    if (videoGenMode === 'image' && !videoInputFile && !videoFromImageUrl) {
      setError("Please upload a reference image for image-to-video generation.");
      return;
    }
    setIsGeneratingVideo(true);
    setError(null);
    setCurrentVideoJob(null);
    try {
      const token = localStorage.getItem("token");

      // Image-to-video: either direct upload or from generated image
      const hasImageSource = videoGenMode === 'image' && videoInputFile || videoFromImageUrl;
      if (hasImageSource) {
        let imgBlob: Blob;
        let fileName: string;
        if (videoFromImageUrl) {
          imgBlob = await fetch(videoFromImageUrl).then(r => r.blob());
          fileName = 'reference.jpg';
        } else {
          imgBlob = videoInputFile!;
          fileName = videoInputFile!.name;
        }
        const formData = new FormData();
        formData.append('model', selectedVideoModel);
        formData.append('prompt', prompt);
        formData.append('durationSeconds', String(videoDuration));
        formData.append('audioEnabled', String(videoAudioEnabled));
        formData.append('aspectRatio', videoAspectRatio);
        formData.append('resolution', videoResolution);
        formData.append('image', imgBlob, fileName);
        const res = await axios.post(
          `${API_BASE_URL}/api/video-gen/image-to-video`,
          formData,
          { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'multipart/form-data' } }
        );
        const job: VideoJob = res.data;
        setCurrentVideoJob(job);
        startVideoPolling(job.falRequestId);
        return;
      }

      const res = await axios.post(
        `${API_BASE_URL}/api/video-gen/text-to-video`,
        {
          model: selectedVideoModel,
          prompt,
          durationSeconds: videoDuration,
          audioEnabled: videoAudioEnabled,
          aspectRatio: videoAspectRatio,
          resolution: videoResolution,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const job: VideoJob = res.data;
      setCurrentVideoJob(job);
      startVideoPolling(job.falRequestId);
    } catch (err: any) {
      if (
        err.response?.data === "FREE_VIDEO_LIMIT_REACHED" ||
        err.response?.status === 402 ||
        err.response?.status === 403 ||
        (typeof err.response?.data === 'string' && err.response.data.includes("FREE LIMIT REACHED, PLEASE UPGRADE."))
      ) {
        setShowFreeVideoModal(true);
      } else {
         setError(
          typeof err.response?.data === 'string' && err.response.data.length < 200
            ? `AI model error: ${err.response.data}`
            : err.message || "The AI model ran into an issue — please try again."
        );
      }
      setIsGeneratingVideo(false);
    }
  };

  // ─────────────────── DOWNLOAD HELPERS ────────────────────────────────────

  const handleDownloadAudio = async () => {
    if (!generatedAudio) return;
    try {
      const res = await fetch(generatedAudio);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ai-voice-${Date.now()}.mp3`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      window.open(generatedAudio, '_blank');
    }
  };

  /**
   * Fetch-only half of the voice history flow. Same endpoint, same
   * setters, same access-denied handling as before — extracted so the
   * studio rail can load history WITHOUT toggling the inline panel.
   */
  const loadVoiceHistory = useCallback(() => {
    setStudioHistoryLoaded((p) => ({ ...p, voice: true }));
    setVoiceHistoryLoading(true);
    const tok = localStorage.getItem("token");
    fetch(`${API_BASE_URL}/api/sole-tts/history`, {
      headers: { Authorization: `Bearer ${tok}` },
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.hasAccess === false || data.error) {
          setVoiceHistoryAccessDenied(true);
        } else {
          setVoiceHistory(data.history || []);
        }
      })
      .catch(() => {})
      .finally(() => setVoiceHistoryLoading(false));
  }, []);

  const handleDownloadImage = async (imageUrl: string, id: number) => {
    const res = await fetch(imageUrl);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ai-image-${id}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ─────────────────── COMPUTED ─────────────────────────────────────────────

  const isGenerating = isGeneratingVoice || isGeneratingImage || isGeneratingVideo;

  const activeVoices =
    selectedVoiceProvider === "GOOGLE" ? voices : externalVoices;

  const imageCreditCost = useMemo(() => getImageCreditCost(
    selectedImageModel.toUpperCase().replace(/-/g, "_"),
    imageSize,
    imageQuality
  ), [selectedImageModel, imageSize, imageQuality]);

  const imageModelCfg =
    IMAGE_MODEL_CONFIG[selectedImageModel.toUpperCase().replace(/-/g, "_")];

  const isFreeUser = !isLoggedIn || !imageUsage || imageUsage.planType === "FREE";

  const ALL_IMAGE_MODELS_FREE = [
    { id: "NANO_BANANA_3",   displayName: "Nano Banana 3 🔒" },
    { id: "NANO_BANANA_PRO", displayName: "Nano Banana Pro 🔒" },
    { id: "SEEDREAM_5_5",    displayName: "Seedream 5.5 🔒" },
    { id: "FLUX_3_1_FAST",   displayName: "FLUX 3.1 🔒" },
  ];

  const ALL_IMAGE_MODELS_PAID = [
    { id: "NANO_BANANA_3",   displayName: "Nano Banana 3" },
    { id: "NANO_BANANA_PRO", displayName: "Nano Banana Pro ✨" },
    { id: "SEEDREAM_5_5",    displayName: "Seedream 5.5" },
    { id: "FLUX_3_1_FAST",   displayName: "FLUX 3.1 ⚡" },
  ];

  const planType = imageUsage?.planType ?? "FREE";
  const availableImageModels = useMemo(() => {
    return (!isLoggedIn || planType === "FREE") ? ALL_IMAGE_MODELS_FREE : ALL_IMAGE_MODELS_PAID;
  }, [isLoggedIn, planType]);

  const loadImageHistory = useCallback(() => {
    setStudioHistoryLoaded((p) => ({ ...p, image: true }));
    setImageHistoryLoading(true);
    const tok = localStorage.getItem("token");
    fetch(`${API_BASE_URL}/api/sole-image-gen/history`, {
      headers: { Authorization: `Bearer ${tok}` },
    })
      .then((r) => r.json())
      .then(setImageHistory)
      .catch(() => {})
      .finally(() => setImageHistoryLoading(false));
  }, []);

  const loadVideoHistory = useCallback(() => {
    setStudioHistoryLoaded((p) => ({ ...p, video: true }));
    setVideoHistoryLoading(true);
    const tok = localStorage.getItem("token");
    fetch(`${API_BASE_URL}/api/video-gen/history`, {
      headers: { Authorization: `Bearer ${tok}` },
    })
      .then((r) => r.json())
      .then((data: VideoJob[]) => setVideoHistory(data.filter(j => j.status === "COMPLETED")))
      .catch(() => {})
      .finally(() => setVideoHistoryLoading(false));
  }, []);

 

  const handleTabChange = useCallback((t: Tab) => {
    setActiveTab(t);
    setPrompt("");
    setError(null);
    setImageGenMode('text');
    setInputImageFile(null);
    setInputImagePreview(null);
    if (t !== 'video') {
      setVideoFromImageUrl(null);
      setVideoGenMode('text');
      setVideoInputFile(null);
      setVideoInputPreview(null);
    }
    setCarouselError(null);
    if (t !== 'image') {
      setCarouselPrompts(["", "", ""]);
      setCarouselFiles([null, null, null]);
      setCarouselPreviews([null, null, null]);
      setCarouselImages([null, null, null]);
    }
  }, []);

  const videoModelOptions = useMemo(() => {
    const models = isLoggedIn && videoModels.length > 0
      ? videoModels
      : STATIC_VIDEO_MODELS.map((m) => ({
          id: m.id, displayName: m.name,
          creditCosts: [{ duration: 5, audio: false, credits: m.cr }],
        }));
    return models.map((m: any) => ({
      value: m.id,
      // Stable per-model price (model's own defaults) — never re-prices when you switch models.
      label: `${m.displayName} · ${pickerVideoCredits(m.id)}cr`,
      logo: MODEL_LOGOS[m.id] ?? undefined,
    }));
  }, [isLoggedIn, videoModels]);  

  /* ══════════════════════════════════════════════════════════
     STUDIO SHELL — derived values only.
     Every figure below is read from state the page already
     fetches. No new endpoints, no new credit maths.
     ══════════════════════════════════════════════════════════ */

  /** Single wallet balance. Usage endpoints refresh after each
   *  generation, so this stays current without extra requests. */
  const studioCreditBalance = useMemo<number | null>(() => {
    if (typeof imageUsage?.balance === "number") return imageUsage.balance;
    if (typeof videoCredits?.balance === "number") return videoCredits.balance;
    return authCreditBalance;
  }, [imageUsage, videoCredits, authCreditBalance]);

  const studioPlanLabel = useMemo(() => {
    if (!isLoggedIn) return "Free plan";
    const p = imageUsage?.planType ?? videoCredits?.planType ?? "FREE";
    return p === "FREE" ? "Free plan" : `${p.charAt(0)}${p.slice(1).toLowerCase()} plan`;
  }, [isLoggedIn, imageUsage, videoCredits]);

  /** Meter is only meaningful for voice, where a hard monthly
   *  character limit exists. Null elsewhere so the bar hides. */
  const studioPlanMeter = useMemo<number | null>(() => {
    const limit = ttsUsage?.voiceCharsLimit ?? 0;
    if (!limit) return null;
    const used = ttsUsage?.voiceCharsUsed ?? 0;
    return Math.min(1, Math.max(0, 1 - used / limit));
  }, [ttsUsage]);

  const studioUserName = useMemo(
    () => [userProfile?.firstName, userProfile?.lastName].filter(Boolean).join(" ").trim(),
    [userProfile]
  );

  /** Normalise the three existing history arrays into one shape. */
  const studioHistoryItems = useMemo<StudioHistoryItem[]>(() => {
    if (activeTab === "image") {
      return imageHistory.map((img) => ({
        key: `image-${img.id}`,
        id: img.id,
        kind: "image" as Tab,
        title: studioTitleFromPrompt(img.prompt, "Untitled image"),
        prompt: img.prompt || "",
        thumbUrl: img.imagePath,
        createdAt: img.createdAt,
      }));
    }
    if (activeTab === "video") {
      return videoHistory.map((v) => ({
        key: `video-${v.id}`,
        id: v.id,
        kind: "video" as Tab,
        title: studioTitleFromPrompt(v.prompt, "Untitled video"),
        prompt: v.prompt || "",
        videoUrl: v.videoUrl || null,
        createdAt: v.createdAt,
      }));
    }
    return voiceHistory.map((a) => ({
      key: `voice-${a.id}`,
      id: a.id,
      kind: "voice" as Tab,
      title: `Voice clip #${a.id}`,
      prompt: "",
      audioUrl: a.presignedUrl || `${CDN_URL}/${a.audioPath}`,
      createdAt: a.createdAt,
    }));
  }, [activeTab, imageHistory, videoHistory, voiceHistory]);

  const studioHistoryLoading =
    activeTab === "image" ? imageHistoryLoading
    : activeTab === "video" ? videoHistoryLoading
    : voiceHistoryLoading;

  const loadStudioHistory = useCallback(() => {
    if (!isLoggedIn) return;
    if (activeTab === "image") loadImageHistory();
    else if (activeTab === "video") loadVideoHistory();
    else loadVoiceHistory();
  }, [isLoggedIn, activeTab, loadImageHistory, loadVideoHistory, loadVoiceHistory]);

  /** Lazily load history for the ACTIVE tab only, once per tab per
   *  session, and only after the initial data burst has settled. */
  useEffect(() => {
    if (!STUDIO_FLAGS.autoLoadHistory) return;
    if (!STUDIO_FLAGS.showHistoryRail) return;
    if (!isLoggedIn) return;
    if (studioHistoryLoaded[activeTab]) return;
    const t = setTimeout(() => loadStudioHistory(), 3000);
    return () => clearTimeout(t);
  }, [isLoggedIn, activeTab, studioHistoryLoaded, loadStudioHistory]);

  /** Reset the composer without touching credits, plan or auth. */
  const handleNewCreation = useCallback(() => {
    setPrompt("");
    setError(null);
    setGeneratedAudio(null);
    setGeneratedImages([]);
    setCurrentImageJob(null);
    setCurrentVideoJob(null);
    setImageGenMode("text");
    setInputImageFile(null);
    setInputImagePreview(null);
    setVideoGenMode("text");
    setVideoInputFile(null);
    setVideoInputPreview(null);
    setVideoFromImageUrl(null);
    setCarouselError(null);
    setCarouselPrompts(["", "", ""]);
    setCarouselFiles([null, null, null]);
    setCarouselPreviews([null, null, null]);
    setCarouselImages([null, null, null]);
    setCarouselSlide(0);
    setCarouselSharedFile(null);
    setCarouselSharedPreview(null);
    setCarouselUseSharedImage(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleStudioReuse = useCallback((item: StudioHistoryItem) => {
    if (item.prompt) setPrompt(item.prompt);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleStudioOpen = useCallback((item: StudioHistoryItem) => {
    if (item.kind === "voice" && item.audioUrl) {
      if (demoAudioRef.current) {
        demoAudioRef.current.pause();
        demoAudioRef.current.currentTime = 0;
      }
      const vid = `history-${item.id}`;
      if (playingDemo === vid) { setPlayingDemo(null); return; }
      const audio = new Audio(item.audioUrl);
      audio.play().catch(() => setPlayingDemo(null));
      audio.onended = () => setPlayingDemo(null);
      audio.onerror = () => setPlayingDemo(null);
      demoAudioRef.current = audio;
      setPlayingDemo(vid);
      return;
    }
    const url = item.thumbUrl || item.videoUrl;
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }, [playingDemo]);

  const studioSidebarNode = (
    <StudioSidebar
      activeTab={activeTab}
      isLoggedIn={isLoggedIn}
      userName={studioUserName}
      userEmail={userProfile?.email || ""}
      userPicture={userProfile?.picture || null}
      creditBalance={studioCreditBalance}
      planLabel={studioPlanLabel}
      planMeter={studioPlanMeter}
      onSwitchTab={handleTabChange}
      onNewCreation={handleNewCreation}
      onClose={() => setStudioSidebarOpen(false)}
    />
  );

  const studioTopbarNode = (
    <StudioTopbar
      title="AI Content Studio"
      subtitle="Create AI voice, images and video in seconds"
      isLoggedIn={isLoggedIn}
      creditBalance={studioCreditBalance}
      userName={studioUserName}
      userEmail={userProfile?.email || ""}
      userPicture={userProfile?.picture || null}
      darkMode={darkMode}
      onToggleTheme={() => setDarkMode((d) => !d)}
      onOpenSidebar={() => setStudioSidebarOpen(true)}
      onSignIn={() => setShowLoginModal(true)}
    />
  );

  const studioRailNode = (
    <StudioHistoryRail
      activeTab={activeTab}
      items={studioHistoryItems}
      loading={studioHistoryLoading}
      loaded={studioHistoryLoaded[activeTab]}
      isLoggedIn={isLoggedIn}
      accessDenied={activeTab === "voice" && voiceHistoryAccessDenied}
      limit={STUDIO_FLAGS.historyRailLimit}
      onLoad={loadStudioHistory}
      onSignIn={() => setShowLoginModal(true)}
      onReuse={handleStudioReuse}
      onOpen={handleStudioOpen}
    />
  );

  // ─────────────────── RENDER ───────────────────────────────────────────────

  if (isPageLoading) {
    return (
      <div className="cac-loading">
        <div className="cac-spinner" />
      </div>
    );
  }

  return (
    <>
    <div className="cac-page" data-theme={darkMode ? "dark" : "light"}>

      {/* ── Studio zone: workspace shell + tool ── */}
      <div className="cac-dark-zone">

      <StudioShell
        sidebar={studioSidebarNode}
        topbar={studioTopbarNode}
        rail={studioRailNode}
        showRail={STUDIO_FLAGS.showHistoryRail}
        sidebarOpen={studioSidebarOpen}
        onCloseSidebar={() => setStudioSidebarOpen(false)}
      >

      {/* ── Main Tool ── */}
      <main className="cac-main cac-main--studio">
        <StudioNewFeatureCard />
        <Coachmark
          target='[data-nav="content-engine"]'
          storageKey="scenith_cm_content_engine"
          title="Not sure what to create?"
          body="Content Engine plans your next 25 days — hooks, captions and CTAs for every platform. Then send any piece straight back here to make it."
          ctaLabel="Show me →"
          ctaHref="/create-ai-content/content-engine?src=coachmark"
          onCta={() => { try { (window as any).gtag?.("event", "content_engine_cta_click", { source: "coachmark" }); } catch {} }}
        />      
        {/* ─ Tabs ─ */}
        <div className="cac-tabs">
          {(["voice", "image", "video"] as Tab[]).map((t) => (
            <button
              key={t}
              className={`cac-tab ${activeTab === t ? "active" : ""}`}
              onClick={() => handleTabChange(t)}
            >
              {t === "voice" && "🎙️ Voice"}
              {t === "image" && "🖼️ Image"}
              {t === "video" && "🎬 Video"}
            </button>
          ))}
        </div>

        {/* ─ Prompt + Voice side-by-side for voice tab, full-width for others ─ */}
        {activeTab === "voice" && (
          <>
          <div className="cac-voice-layout">
            {/* LEFT: prompt card */}
            <div className="cac-voice-layout-left">
              <div className="cac-prompt-card">
                <textarea
                  className="cac-textarea"
                  placeholder="Type your script here…"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  disabled={isGenerating}
                  maxLength={2000}
                />
                <div className="cac-options-row">
                  {/* Provider toggle */}
                  <div className="cac-toggle-group">
                    {(["GOOGLE", "OPENAI", "AZURE"] as const).map((p) => (
                      <button
                        key={p}
                        className={`cac-toggle-btn ${selectedVoiceProvider === p ? "active" : ""}`}
                        onClick={() => {
                          if ((p === "OPENAI" || p === "AZURE") && !ttsUsage?.isPaid) {
                            window.location.href = "/pricing";
                            return;
                          }
                          setSelectedVoiceProvider(p);
                          setSelectedVoice(null);
                        }}
                        style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                      >
                        <ModelLogo modelKey={p} size={13} />
                        {p === "GOOGLE" && "Google"}
                        {p === "OPENAI" && <>OpenAI{!ttsUsage?.isPaid && " 👑"}</>}
                        {p === "AZURE"  && <>Azure{!ttsUsage?.isPaid  && " 👑"}</>}
                      </button>
                    ))}
                  </div>
                  {/* Speed */}
                  {isLoggedIn && (
                    <select
                      className="cac-select"
                      value={voiceSpeed}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!ttsUsage?.isPaid && val > 2.0) {
                          window.location.href = "/pricing";
                          return;
                        }
                        setVoiceSpeed(val);
                      }}
                    >
                      {[0.5, 1.0, 1.25, 1.5, 1.75, 2.0].map((s) => (
                        <option key={s} value={s}>⚡ {s}x</option>
                      ))}
                      {[3.0, 4.0].map((s) => (
                        <option key={s} value={s} disabled={!ttsUsage?.isPaid}>
                          ⚡ {s}x{!ttsUsage?.isPaid ? " 👑" : ""}
                        </option>
                      ))}
                    </select>
                  )}
                  {/* Credits */}
                  <span className="cac-credit-pill" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    {isLoggedIn
                      ? `🎙️ ${((ttsUsage?.voiceCharsLimit ?? 0) - (ttsUsage?.voiceCharsUsed ?? 0)).toLocaleString()} chars left`
                      : "🎙️ 600 chars free"}
                    <Tip id="voiceChars" />
                  </span>
                  {selectedVoice && (
                    <span className="cac-selected-voice-pill">
                      {selectedVoice.humanName || selectedVoice.voiceName} ✓
                    </span>
                  )}
                </div>
                {(error || carouselError) && (
                  <div className="cac-error cac-error-animated">⚠️ {error || carouselError}</div>
                )}
                <div className="cac-cta-row">
                  <div style={{ flex: 1 }} />
                  {!isLoggedIn ? (
                    <button className="cac-generate-btn cac-generate-btn--sm" onClick={() => setShowLoginModal(true)}>
                      🔒 Sign Up Free & Generate
                    </button>
                  ) : (
                    <button
                      className="cac-generate-btn cac-generate-btn--sm"
                      onClick={handleGenerateVoice}
                      disabled={isGeneratingVoice || !prompt.trim() || !selectedVoice}
                    >
                      {isGeneratingVoice ? (
                        <><span className="cac-btn-spinner" />Generating…</>
                      ) : "🎙️ Generate Voice"}
                    </button>
                  )}
                  <button
                    className="cac-generate-btn cac-generate-btn--sm cac-generate-btn--video"
                    onClick={() => {
                      const videoPrompt = `Make video narration with a model speaking this script: "${prompt}"`;
                      setActiveTab('video');
                      setPrompt(videoPrompt);
                    }}
                    disabled={!prompt.trim()}
                    title="Generate a video with this script as narration"
                  >
                    🎬 Make Video →
                  </button>
                  {isLoggedIn && (
                    <a href="/pricing" className="cac-upgrade-link cac-upgrade-link--sm">Get More Credits →</a>
                  )}
                </div>
              </div>
              {/* Voice output below prompt on left side */}
              {generatedAudio && (
                <div
                  ref={resultRef}
                  className="cac-result-card cac-result-card--appear"
                >
                  <div className="cac-result-header">
                    <span>🎙️ Your AI Voice</span>
                    <a href="/pricing" className="cac-upgrade-badge">✨ Upgrade for more →</a>
                  </div>
                  <audio controls src={generatedAudio} className="cac-audio-player" />
                  <div className="cac-result-actions">
                    <button className="cac-action-btn primary" onClick={handleDownloadAudio}>
                      📥 Download MP3
                    </button>
                    <button
                      className="cac-action-btn secondary"
                      onClick={() => { setGeneratedAudio(null); setPrompt(""); }}
                    >
                      🔄 New Voice
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT: voice panel */}
            <div className="cac-voice-layout-right">
              <div className="cac-voice-panel">
                <div className="cac-voice-panel-header">
                  <span className="cac-panel-label">Select Voice</span>
                  {selectedVoice && (
                    <span className="cac-selected-voice-pill">
                      {selectedVoice.humanName || selectedVoice.voiceName} ✓
                    </span>
                  )}
                </div>
                {/* Filters — Google only */}
                {selectedVoiceProvider === "GOOGLE" && (
                  <div style={{ display: "flex", gap: 6, padding: "8px 12px", borderBottom: "1px solid var(--cac-border-soft)" }}>
                    <CustomDropdown
                      style={{ flex: 1, minWidth: 0 }}
                      placeholder="🌍 All Languages"
                      value={filterLanguage}
                      options={[
                        { value: "", label: "🌍 All Languages" },
                        ...uniqueLanguages.map(l => ({ value: l, label: l })),
                      ]}
                      onChange={setFilterLanguage}
                      maxHeight={200}
                    />
                    <CustomDropdown
                      style={{ flex: 1, minWidth: 0 }}
                      placeholder="👤 All Genders"
                      value={filterGender}
                      options={[
                        { value: "", label: "👤 All Genders" },
                        ...uniqueGenders.map(g => ({ value: g, label: g })),
                      ]}
                      onChange={setFilterGender}
                      maxHeight={160}
                    />
                  </div>
                )}
                <div className="cac-voice-list">
                  {activeVoices.length === 0 ? (
                    <p className="cac-empty">Loading voices…</p>
                  ) : (
                    activeVoices.map((v) => {
                      const vid = `${v.voiceName}-${v.voiceStyle || "default"}`;
                      const isSelected = selectedVoiceProvider === "GOOGLE"
                        ? selectedVoice?.voiceName === v.voiceName &&
                          selectedVoice?.voiceStyle === v.voiceStyle
                        : selectedVoice?.voiceId === v.voiceId &&
                          selectedVoice?.voiceId !== undefined;
                      return (
                        <div
                          key={vid}
                          className={`cac-voice-item ${isSelected ? "selected" : ""}`}
                          onClick={() => setSelectedVoice(v)}
                        >
                          {v.profileUrl ? (
                            <img src={v.profileUrl} alt="" className="cac-voice-avatar" />
                          ) : (
                            <div className="cac-voice-avatar-fallback">
                              {v.gender === "Female" ? "👩" : "👨"}
                            </div>
                          )}
                          <div className="cac-voice-info">
                            <span className="cac-voice-name">
                              {v.humanName || v.voiceName}
                              {v.voiceStyle && (
                                <span className="cac-voice-style-badge">{v.voiceStyle}</span>
                              )}
                            </span>
                            <span className="cac-voice-meta">{v.language} · {v.gender}</span>
                          </div>
                          <button
                            className="cac-demo-btn"
                            onClick={(e) => { e.stopPropagation(); handlePlayDemo(v); }}
                          >
                            {playingDemo === vid ? "⏸️" : "▶️"}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
        )}
        {activeTab !== "voice" && (
          /* Image / Video tab — full width prompt card */
         <div className="cac-prompt-card">

            {/* ── Image gen mode toggle ── */}
            {activeTab === "image" && (
              <div style={{ display: 'flex', gap: 2, padding: '10px 12px 0', borderBottom: '1px solid rgba(99,85,220,0.08)' }}>
                {[
                  { value: 'text', label: '✍️ Text to Image', disabled: false },
                  { value: 'image', label: '🖼️ Image to Image', disabled: !IMAGE_MODEL_CONFIG[selectedImageModel.toUpperCase().replace(/-/g, '_')]?.supportsImg2Img },
                  { value: 'carousel', label: '🎠 Carousel', disabled: false, isNew: true },
                ].map(m => (
                  <button key={m.value}
                    onClick={() => {
                      if (!m.disabled) {
                        setImageGenMode(m.value as 'text' | 'image' | 'carousel');
                        setInputImageFile(null);
                        setInputImagePreview(null);
                        if (m.value !== 'carousel') {
                          setCarouselPrompts(["", "", ""]);
                          setCarouselFiles([null, null, null]);
                          setCarouselPreviews([null, null, null]);
                          setCarouselImages([null, null, null]);
                          setCarouselError(null);
                          setCarouselSharedFile(null);
                          setCarouselSharedPreview(null);
                          setCarouselUseSharedImage(false);
                        }
                      }
                    }}
                    disabled={!!m.disabled}
                    style={{
                      padding: '5px 14px', borderRadius: 8, border: 'none',
                      cursor: m.disabled ? 'not-allowed' : 'pointer',
                      fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700,
                      background: imageGenMode === m.value ? 'linear-gradient(135deg, #6355dc, #8b5cf6)' : 'transparent',
                      color: imageGenMode === m.value ? '#fff' : m.disabled ? 'var(--cac-muted)' : 'var(--cac-accent)',
                      transition: 'all 0.15s',
                      position: 'relative',
                    }}
                  >
                    {m.label}
                    {(m as any).isNew && (
                      <span style={{
                        position: 'absolute', top: -6, right: -4,
                        background: 'linear-gradient(135deg, #f59e0b, #f97316)',
                        color: '#fff', fontSize: 8, fontWeight: 800,
                        letterSpacing: '0.06em', textTransform: 'uppercase',
                        padding: '1px 5px', borderRadius: 999,
                        boxShadow: '0 2px 6px rgba(245,158,11,0.45)',
                        pointerEvents: 'none',
                      }}>NEW</span>
                    )}
                  </button>
                ))}
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, marginLeft: 6, paddingBottom: 4 }}>
                  <Tip id="imgToImg" />
                  <Tip id="carousel" />
                </span>                
              </div>
            )}

            {/* ── Carousel UI ── */}
            {activeTab === "image" && imageGenMode === 'carousel' && (
              <div style={{ padding: '12px 12px 0' }}>
                {/* Shared image toggle */}
                <div style={{ marginBottom: 10, padding: '10px 12px', background: 'rgba(99,85,220,0.04)', borderRadius: 10, border: '1px solid rgba(99,85,220,0.12)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: carouselUseSharedImage ? 10 : 0 }}>
                    <input
                      type="checkbox"
                      checked={carouselUseSharedImage}
                      onChange={e => {
                        setCarouselUseSharedImage(e.target.checked);
                        if (!e.target.checked) { setCarouselSharedFile(null); setCarouselSharedPreview(null); }
                      }}
                      disabled={isGeneratingCarousel}
                      style={{ accentColor: 'var(--cac-accent)', width: 14, height: 14 }}
                    />
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--cac-accent)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      🔗 Use same reference image for all slides
                      <Tip id="carouselShared" />
                    </span>
                  </label>
                  {carouselUseSharedImage && (
                    !carouselSharedPreview ? (
                      <div
                        onClick={() => !isGeneratingCarousel && carouselSharedInputRef.current?.click()}
                        style={{
                          border: '1.5px dashed rgba(99,85,220,0.3)', borderRadius: 8,
                          padding: '10px', textAlign: 'center',
                          cursor: isGeneratingCarousel ? 'not-allowed' : 'pointer',
                          background: 'rgba(99,85,220,0.02)', transition: 'all 0.2s',
                        }}
                        onMouseEnter={e => { if (!isGeneratingCarousel) e.currentTarget.style.borderColor = '#6355dc'; }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(99,85,220,0.3)'; }}
                      >
                        <p style={{ fontSize: 11.5, color: '#6355dc', fontWeight: 600, margin: 0 }}>
                          📎 Upload shared reference image (applied to all 3 slides)
                        </p>
                        <input
                          ref={carouselSharedInputRef}
                          type="file" accept="image/*" style={{ display: 'none' }}
                          onChange={e => {
                            const f = e.target.files?.[0];
                            if (f) { setCarouselSharedFile(f); setCarouselSharedPreview(URL.createObjectURL(f)); }
                          }}
                        />
                      </div>
                    ) : (
                      <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', height: 64 }}>
                        <img src={carouselSharedPreview} alt="Shared reference" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to right, rgba(0,0,0,0.3), transparent)', display: 'flex', alignItems: 'center', padding: '0 10px' }}>
                          <span style={{ fontSize: 11, color: '#fff', fontWeight: 600 }}>✓ Shared across all slides</span>
                        </div>
                        {!isGeneratingCarousel && (
                          <button onClick={() => { setCarouselSharedFile(null); setCarouselSharedPreview(null); }}
                            style={{ position: 'absolute', top: 4, right: 4, background: 'rgba(0,0,0,0.6)', border: 'none', color: '#fff', borderRadius: '50%', width: 20, height: 20, cursor: 'pointer', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                        )}
                      </div>
                    )
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginBottom: 10 }}>
                  {([0, 1, 2] as const).map(i => (
                    <div key={i} style={{
                      border: `1.5px solid ${carouselImages[i] ? '#10b981' : carouselProgress === i + 1 ? '#f59e0b' : 'rgba(99,85,220,0.18)'}`,
                      borderRadius: 12, overflow: 'hidden', background: 'var(--cac-surface)',
                      transition: 'border-color 0.2s',
                    }}>
                      {/* Slide header */}
                      <div style={{
                        padding: '7px 12px', borderBottom: '1px solid rgba(99,85,220,0.08)',
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        background: 'rgba(99,85,220,0.03)',
                      }}>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--cac-accent)' }}>Slide {i + 1}</span>
                        {carouselProgress === i + 1 && isGeneratingCarousel && (
                          <span style={{ fontSize: 10.5, color: '#f59e0b', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                            <span className="cac-btn-spinner" style={{ width: 10, height: 10, borderWidth: 1.5 }} />Generating…
                          </span>
                        )}
                        {carouselImages[i] && !isGeneratingCarousel && (
                          <span style={{ fontSize: 10.5, color: '#10b981', fontWeight: 700 }}>✓ Done</span>
                        )}
                      </div>

                      {/* Prompt textarea */}
                      <textarea
                        className="cac-textarea"
                        placeholder={`Describe slide ${i + 1}…`}
                        value={carouselPrompts[i]}
                        onChange={e => {
                          const next: [string, string, string] = [...carouselPrompts] as [string, string, string];
                          next[i] = e.target.value;
                          setCarouselPrompts(next);
                        }}
                        disabled={isGeneratingCarousel}
                        maxLength={2000}
                        style={{ minHeight: 72, borderRadius: 0, border: 'none', borderBottom: '1px solid rgba(99,85,220,0.08)', resize: 'vertical', fontSize: 12 }}
                      />

                      {/* Image upload for this slide — hidden when shared image is active */}
                      <div style={{ padding: '8px 10px', borderBottom: '1px solid rgba(99,85,220,0.06)', display: carouselUseSharedImage ? 'none' : 'block' }}>
                        {!carouselPreviews[i] ? (
                          <div
                            onClick={() => !isGeneratingCarousel && carouselInputRefs[i].current?.click()}
                            style={{
                              border: '1.5px dashed rgba(99,85,220,0.25)', borderRadius: 8,
                              padding: '8px', textAlign: 'center',
                              cursor: isGeneratingCarousel ? 'not-allowed' : 'pointer',
                              background: 'rgba(99,85,220,0.02)', transition: 'all 0.2s',
                              opacity: isGeneratingCarousel ? 0.5 : 1,
                            }}
                            onMouseEnter={e => { if (!isGeneratingCarousel) e.currentTarget.style.borderColor = '#6355dc'; }}
                            onMouseLeave={e => { e.currentTarget.style.borderColor = 'rgba(99,85,220,0.25)'; }}
                          >
                            <p style={{ fontSize: 11, color: '#6355dc', fontWeight: 600, margin: 0 }}>
                              📎 Add reference image (optional)
                            </p>
                            <input
                            ref={carouselInputRefs[i]}
                              type="file" accept="image/*" style={{ display: 'none' }}
                              onChange={e => {
                                const f = e.target.files?.[0];
                                if (f) {
                                  const next = [...carouselFiles] as [File | null, File | null, File | null];
                                  next[i] = f;
                                  setCarouselFiles(next);
                                  const prevNext = [...carouselPreviews] as [string | null, string | null, string | null];
                                  prevNext[i] = URL.createObjectURL(f);
                                  setCarouselPreviews(prevNext);
                                }
                              }}
                            />
                          </div>
                        ) : (
                          <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', height: 56 }}>
                            <img src={carouselPreviews[i]!} alt="Reference" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                            {!isGeneratingCarousel && (
                              <button onClick={() => {
                                const fn = [...carouselFiles] as [File | null, File | null, File | null]; fn[i] = null; setCarouselFiles(fn);
                                const pn = [...carouselPreviews] as [string | null, string | null, string | null]; pn[i] = null; setCarouselPreviews(pn);
                              }} style={{ position: 'absolute', top: 4, right: 4, background: 'rgba(0,0,0,0.6)', border: 'none', color: '#fff', borderRadius: '50%', width: 20, height: 20, cursor: 'pointer', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Generated thumbnail */}
                      {carouselImages[i] && (
                        <div style={{ position: 'relative' }}>
                          <img src={carouselImages[i]!.imagePath} alt={`Slide ${i + 1} result`}
                            style={{ width: '100%', height: 100, objectFit: 'cover', display: 'block' }} />
                          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.4), transparent)', display: 'flex', alignItems: 'flex-end', padding: 6 }}>
                            <button
                              onClick={() => handleDownloadImage(carouselImages[i]!.imagePath, carouselImages[i]!.id)}
                              style={{ background: 'rgba(255,255,255,0.9)', border: 'none', borderRadius: 6, padding: '3px 8px', fontSize: 10.5, fontWeight: 700, cursor: 'pointer', color: '#374151' }}
                            >📥 Download</button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Progress bar */}
                {isGeneratingCarousel && (
                  <div style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontSize: 11.5, color: 'var(--cac-muted)', fontWeight: 600 }}>
                        Generating slide {carouselProgress} of {carouselPrompts.filter(p => p.trim()).length}…
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--cac-muted)' }}>
                        {Math.round((carouselProgress - 1) / Math.max(carouselPrompts.filter(p => p.trim()).length, 1) * 100)}%
                      </span>
                    </div>
                    <div style={{ height: 4, background: 'rgba(99,85,220,0.12)', borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{
                        height: '100%', borderRadius: 999,
                        background: 'linear-gradient(90deg, #6355dc, #8b5cf6)',
                        width: `${((carouselProgress - 1) / Math.max(carouselPrompts.filter(p => p.trim()).length, 1)) * 100}%`,
                        transition: 'width 0.4s ease',
                      }} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Image upload area for img2img ── */}
            {activeTab === "image" && imageGenMode === 'image' && (
              <div style={{ padding: '10px 12px 0' }}>
                {!inputImagePreview ? (
                  <div
                    onClick={() => inputImageRef.current?.click()}
                    style={{
                      border: '2px dashed rgba(99,85,220,0.3)', borderRadius: 12,
                      padding: '16px', textAlign: 'center', cursor: 'pointer',
                      background: 'rgba(99,85,220,0.03)', transition: 'all 0.2s',
                    }}
                    onMouseEnter={e => (e.currentTarget.style.borderColor = '#6355dc')}
                    onMouseLeave={e => (e.currentTarget.style.borderColor = 'rgba(99,85,220,0.3)')}
                  >
                    <div style={{ fontSize: 22, marginBottom: 4 }}>🖼️</div>
                    <p style={{ fontSize: 12, color: '#6355dc', fontWeight: 600, margin: 0 }}>
                      Drop or click to upload reference image
                    </p>
                    <p style={{ fontSize: 11, color: '#aaa', margin: '2px 0 0' }}>PNG, JPG — up to 10MB</p>
                    <input ref={inputImageRef} type="file" accept="image/*" style={{ display: 'none' }}
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) { setInputImageFile(f); setInputImagePreview(URL.createObjectURL(f)); }
                      }} />
                  </div>
                ) : (
                  <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', maxHeight: 120, display: 'flex', alignItems: 'center', background: '#f5f5ff' }}>
                    <img src={inputImagePreview} alt="Reference" style={{ maxHeight: 120, maxWidth: '100%', objectFit: 'contain', display: 'block', margin: '0 auto' }} />
                    <button onClick={() => { setInputImageFile(null); setInputImagePreview(null); }}
                      style={{ position: 'absolute', top: 6, right: 6, background: 'rgba(0,0,0,0.6)', border: 'none', color: '#fff', borderRadius: '50%', width: 24, height: 24, cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                  </div>
                )}
              </div>
            )}

            <textarea
              className="cac-textarea"
              placeholder={
                activeTab === "image"
                  ? imageGenMode === 'image' ? "Describe how to transform your image…"
                  : imageGenMode === 'carousel' ? "Shared style prompt (optional — individual slide prompts above take priority)…"
                  : "Describe your image…"
                  : "Describe your video…"
              }
              style={imageGenMode === 'carousel' ? { minHeight: 48, fontSize: 12, opacity: 0.75 } : undefined}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={isGenerating}
              maxLength={2000}
            />

            {/* ── Image options ── */}
            {activeTab === "image" && (
              <div className="cac-options-row">

                <CustomDropdown
                  value={selectedImageModel}
                  onChange={(val) => {
                    const cfg = IMAGE_MODEL_CONFIG[val.toUpperCase().replace(/-/g, "_")];
                    setSelectedImageModel(val);
                    setImageSize(cfg?.sizes?.[0]?.value ?? "square");
                    setImageQuality(
                      cfg?.qualities?.some((q) => q.value === "2k")
                        ? "2k"
                        : cfg?.qualities?.[0]?.value ?? "1k"
                    );
                  }}
                  options={availableImageModels.map((m) => ({
                    value: m.id,
                    label: `${m.displayName.replace(/ 🔒| ✨| ⚡/g, '')} · ${getImageCreditCost(m.id.toUpperCase().replace(/-/g, '_'), 'square', 'standard')}cr`,
                    logo: MODEL_LOGOS[m.id.toUpperCase().replace(/-/g, '_')],
                  }))}
                  selectedLabel={(() => {
                    const cost = getImageCreditCost(selectedImageModel.toUpperCase().replace(/-/g, '_'), imageSize, imageQuality);
                    return `${cost}cr`;
                  })()}
                  selectedLogo={MODEL_LOGOS[selectedImageModel.toUpperCase().replace(/-/g, '_')]}
                  style={{ minWidth: 100 }}
                />
                <Tip id="imageModel" />
                {imageModelCfg && imageModelCfg.sizes.length > 1 && (
                  <select className="cac-select" value={imageSize} onChange={(e) => setImageSize(e.target.value)}>
                    {imageModelCfg.sizes.map((s) => {
                      const dimMap: Record<string, string> = {
                        square: "1:1", portrait: "9:16", landscape: "16:9",
                        wide: "3:2", tall: "2:3", ultrawide: "21:9", standard: "4:3",
                      };
                      return (
                        <option key={s.value} value={s.value}>
                          {s.icon} {dimMap[s.value] ?? s.value}
                        </option>
                      );
                    })}
                  </select>
                )}
                {imageModelCfg && imageModelCfg.sizes.length > 1 && <Tip id="imageSize" />}
                {imageModelCfg && imageModelCfg.qualities.length > 1 && (
                  <select className="cac-select" value={imageQuality} onChange={(e) => setImageQuality(e.target.value)}>
                    {imageModelCfg.qualities.map((q) => (
                      <option key={q.value} value={q.value}>{q.label}</option>
                    ))}
                  </select>
                )}
                {imageModelCfg && imageModelCfg.qualities.length > 1 && <Tip id="imageQuality" />}

              </div>
            )}

            {/* ── Video gen mode toggle ── */}
            {activeTab === "video" && (
              <div style={{ display: 'flex', gap: 2, padding: '10px 12px 0', borderBottom: '1px solid rgba(99,85,220,0.08)' }}>
                {[
                  { value: 'text', label: '✍️ Text to Video' },
                  { value: 'image', label: '🖼️ Image to Video' },
                ].map(m => (
                  <button key={m.value}
                    onClick={() => { setVideoGenMode(m.value as 'text' | 'image'); setVideoInputFile(null); setVideoInputPreview(null); setVideoFromImageUrl(null); }}
                    style={{
                      padding: '5px 14px', borderRadius: 8, border: 'none',
                      cursor: 'pointer', fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700,
                      background: videoGenMode === m.value ? 'linear-gradient(135deg, #6355dc, #8b5cf6)' : 'transparent',
                      color: videoGenMode === m.value ? '#fff' : 'var(--cac-accent)',
                      transition: 'all 0.15s',
                    }}
                  >{m.label}</button>
                ))}
                <span style={{ display: 'inline-flex', alignItems: 'center', marginLeft: 6, paddingBottom: 4 }}>
                  <Tip id="imgToVideo" />
                </span>                
              </div>
            )}

            {/* ── Video image upload ── */}
            {activeTab === "video" && videoGenMode === 'image' && !videoFromImageUrl && (
              <div style={{ padding: '10px 12px 0' }}>
                {!videoInputPreview ? (
                  <div
                    onClick={() => videoInputRef.current?.click()}
                    style={{
                      border: '2px dashed rgba(99,85,220,0.3)', borderRadius: 12,
                      padding: '16px', textAlign: 'center', cursor: 'pointer',
                      background: 'rgba(99,85,220,0.03)', transition: 'all 0.2s',
                    }}
                    onMouseEnter={e => (e.currentTarget.style.borderColor = '#6355dc')}
                    onMouseLeave={e => (e.currentTarget.style.borderColor = 'rgba(99,85,220,0.3)')}
                  >
                    <div style={{ fontSize: 22, marginBottom: 4 }}>🖼️</div>
                    <p style={{ fontSize: 12, color: '#6355dc', fontWeight: 600, margin: 0 }}>
                      Drop or click to upload reference image
                    </p>
                    <p style={{ fontSize: 11, color: '#aaa', margin: '2px 0 0' }}>PNG, JPG — used as the starting frame</p>
                    <input ref={videoInputRef} type="file" accept="image/*" style={{ display: 'none' }}
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) { setVideoInputFile(f); setVideoInputPreview(URL.createObjectURL(f)); }
                      }} />
                  </div>
                ) : (
                  <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', maxHeight: 120, display: 'flex', alignItems: 'center', background: '#f5f5ff' }}>
                    <img src={videoInputPreview} alt="Reference" style={{ maxHeight: 120, maxWidth: '100%', objectFit: 'contain', display: 'block', margin: '0 auto' }} />
                    <button onClick={() => { setVideoInputFile(null); setVideoInputPreview(null); }}
                      style={{ position: 'absolute', top: 6, right: 6, background: 'rgba(0,0,0,0.6)', border: 'none', color: '#fff', borderRadius: '50%', width: 24, height: 24, cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                  </div>
                )}
              </div>
            )}

            {/* ── Video from image banner (from generated image) ── */}
            {activeTab === "video" && videoFromImageUrl && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
                background: 'linear-gradient(135deg, rgba(124,58,237,0.08), rgba(219,39,119,0.06))',
                border: '1.5px solid rgba(124,58,237,0.25)', borderRadius: 12, margin: '0 0 8px',
              }}>
                <img src={videoFromImageUrl} alt="Reference" style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#7c3aed' }}>🎬 Animating your image</div>
                  <div style={{ fontSize: 11, color: 'var(--cac-text-2)', marginTop: 2 }}>This image will be used as the video reference. Add a prompt to guide the motion.</div>
                </div>
                <button
                  onClick={() => setVideoFromImageUrl(null)}
                  style={{ background: 'none', border: 'none', color: 'var(--cac-muted)', cursor: 'pointer', fontSize: 16, flexShrink: 0, padding: 4 }}
                  title="Remove reference image"
                >✕</button>
              </div>
            )}

            {/* ── Video options ── */}
            {activeTab === "video" && (
              <div className="cac-options-row">
                <CustomDropdown
                  value={selectedVideoModel}
                  onChange={(val) => setSelectedVideoModel(val)}
                  options={videoModelOptions}
                  selectedLabel={`${calcVideoCredits(selectedVideoModel, videoDuration, videoAudioEnabled, videoResolution)}cr`}
                  selectedLogo={MODEL_LOGOS[selectedVideoModel?.toUpperCase() ?? ''] ?? undefined}
                  style={{ minWidth: 80 }}
                />
                <Tip id="videoModel" />
                {/* ── Resolution selector (only for Wan 2.5 and Grok) ── */}
                {(() => {
                  const id = selectedVideoModel?.toUpperCase() || "";
                  const isWan  = id.includes("WAN");
                  const isGrok = id === "GROK_IMAGINE";
                  const isLuma = id === "LUMA_RAY_3_1";
                  const resOptions = isWan
                    ? VIDEO_RESOLUTION_OPTIONS.wan
                    : isGrok
                    ? VIDEO_RESOLUTION_OPTIONS.grok
                    : isLuma
                    ? VIDEO_RESOLUTION_OPTIONS.luma
                    : null;
                  if (!resOptions) return null;
                  return (
                    <>
                    <select
                      className="cac-select"
                      value={videoResolution}
                      onChange={(e) => setVideoResolution(e.target.value)}
                    >
                      {resOptions.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.icon} {r.label}
                        </option>
                      ))}
                    </select>
                    <Tip id="videoResolution" />
                    </>
                  );
                })()}

                {/* ── Audio toggle ── */}
                {(() => {
                  const id = selectedVideoModel?.toUpperCase() || "";
                  const modelData = (isLoggedIn && videoModels.length > 0 ? videoModels : STATIC_VIDEO_MODELS)
                    .find((m: any) => m.id === selectedVideoModel);
                  const isGrok = id === "GROK_IMAGINE";
                  const supportsAudio = modelData?.supportsAudio ?? false;

                  if (isGrok && supportsAudio) {
                    return (
                      <span title="Audio always included with Grok Imagine" style={{
                        display: 'flex', alignItems: 'center', gap: 4,
                        padding: '5px 9px', borderRadius: 8, flexShrink: 0,
                        background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)',
                        fontSize: 11, color: 'var(--cac-green)', fontFamily: 'inherit', fontWeight: 600,
                      }}>🎵 Audio ✓</span>
                    );
                  }
                  if (!isGrok && supportsAudio) {
                    return (
                      <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', flexShrink: 0 }}
                        title="AI-generated audio (costs more credits)">
                        <input
                          type="checkbox"
                          checked={videoAudioEnabled}
                          onChange={(e) => setVideoAudioEnabled(e.target.checked)}
                          style={{ accentColor: 'var(--cac-accent)', width: 14, height: 14 }}
                        />
                        <span style={{ fontSize: 11, color: 'var(--cac-text-2)', fontWeight: 600, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          🎵 Audio
                          <Tip id="videoAudio" />
                        </span>
                      </label>
                    );
                  }
                  return null;
                })()}                 
               <select
                  className="cac-select"
                  value={videoDuration}
                  onChange={(e) => setVideoDuration(Number(e.target.value))}
                >
                  {VIDEO_DURATION_OPTIONS.map((d) => (
                    <option key={d.value} value={d.value}>{d.label}</option>
                  ))}
                </select>
                <Tip id="videoDuration" />
                <select className="cac-select" value={videoAspectRatio} onChange={(e) => setVideoAspectRatio(e.target.value)}>
                  {VIDEO_ASPECT_RATIOS.map((ar) => (
                    <option key={ar.value} value={ar.value}>{ar.icon} {ar.label}</option>
                  ))}
                </select>               
              </div>
            )}

            {(error || carouselError) && (
              <div className="cac-error cac-error-animated">⚠️ {error || carouselError}</div>
            )}

            <div className="cac-cta-row">
              <div style={{ flex: 1 }} />
              {!isLoggedIn ? (
                <button className="cac-generate-btn" onClick={() => setShowLoginModal(true)}>
                  🔒 Sign Up Free & Generate
                </button>
              ) : activeTab === "image" ? (
                imageGenMode === 'carousel' ? (
                  <button className="cac-generate-btn" onClick={handleGenerateCarousel}
                    disabled={isGeneratingCarousel || carouselPrompts.filter(p => p.trim()).length < 2}>
                    {isGeneratingCarousel
                      ? <><span className="cac-btn-spinner" />Slide {carouselProgress} of {carouselPrompts.filter(p => p.trim()).length}…</>
                      : `🎠 Generate Carousel (${carouselPrompts.filter(p => p.trim()).length || 3} slides)`}
                  </button>
                ) : (
                <button className="cac-generate-btn"
                  onClick={() => {
                    const currentlyFree = !imageUsageRef.current && !imageUsage || 
                      (imageUsageRef.current?.planType ?? imageUsage?.planType ?? "FREE") === "FREE";
                    if (currentlyFree) {
                      setShowImageUpgradeModal(true);
                      return;
                    }
                    handleGenerateImage(false);
                  }}
                  disabled={isGeneratingImage || !prompt.trim() || (imageGenMode === 'image' && !inputImageFile)}>
                  {isGeneratingImage ? (<><span className="cac-btn-spinner" />Generating…</>) : (
                    (() => {
                      const currentlyFree = (imageUsageRef.current?.planType ?? imageUsage?.planType ?? "FREE") === "FREE";
                      return currentlyFree
                        ? "🔒 Unlock AI Images →"
                        : "🖼️ Generate Image";
                    })()
                  )}
                </button>
                )
              ) : activeTab === "video" && isLoggedIn && (!videoCredits || videoCredits?.planType === "FREE") ? (
                <button className="cac-generate-btn" onClick={() => setShowFreeVideoModal(true)}>
                  🎬 Generate Video
                </button>
              ) : (
                <button className="cac-generate-btn" onClick={handleGenerateVideo}
                  disabled={
                    isGeneratingVideo ||
                    !prompt.trim() ||
                    (videoGenMode === 'image' && !videoInputFile && !videoFromImageUrl) ||
                    (!!currentVideoJob && (currentVideoJob.status === "PENDING" || currentVideoJob.status === "PROCESSING"))
                  }>
                  {isGeneratingVideo || (currentVideoJob && (currentVideoJob.status === "PENDING" || currentVideoJob.status === "PROCESSING"))
                    ? (<><span className="cac-btn-spinner" />Generating…</>) : "🎬 Generate Video"}
                </button>
              )}
              {isLoggedIn && <a href="/pricing" className="cac-upgrade-link">Get More Credits →</a>}
            </div>
          </div>
        )}

        {/* ── Image Job Status ── */}
        {activeTab === "image" &&
          currentImageJob &&
          (currentImageJob.status === "PENDING" ||
            currentImageJob.status === "PROCESSING") && (
            <div className="cac-job-card">
              <div className="cac-job-spinner" />
              <div>
                <strong>
                  {currentImageJob.status === "PENDING"
                    ? "Queued — starting soon…"
                    : "Generating your image…"}
                </strong>
                <p>Takes 10–30 sec. You can safely stay on this tab.</p>
              </div>
            </div>
          )}

        {activeTab === "image" && currentImageJob?.status === "FAILED" && (
          <div className="cac-error-card">
            <div style={{ marginBottom: 6 }}>
              ⚠️ <strong>The AI model ran into an issue</strong> — this issue is from model's end, not Scenith.
            </div>
            <div style={{ fontSize: 12, color: 'var(--cac-muted)', marginBottom: 10 }}>
              {currentImageJob.errorMessage
                ? `Model error: ${currentImageJob.errorMessage}`
                : "The model returned an unexpected response. Your credits have been refunded."}
            </div>
            <button onClick={() => setCurrentImageJob(null)}>Dismiss & Try Again</button>
          </div>
        )}

        {/* ── Image Output ── */}
        {activeTab === "image" && generatedImages.length > 0 && (
          <div
            ref={resultRef}
            className="cac-result-card cac-result-card--appear"
          >
            <div className="cac-result-header">
              <span>🖼️ Your AI Image</span>
              <a href="/pricing" className="cac-upgrade-badge">
                ✨ Upgrade for more →
              </a>
            </div>
            {generatedImages.map((img) => (
              <div key={img.id} className="cac-image-result">
                <img
                  src={img.imagePath}
                  alt={img.prompt}
                  className="cac-result-image"
                />
                <div className="cac-result-actions">
                  <button
                    className="cac-action-btn primary"
                    onClick={() =>
                      handleDownloadImage(img.imagePath, img.id)
                    }
                  >
                    📥 Download PNG
                  </button>
                  <button
                    className="cac-action-btn secondary"
                    onClick={() => {
                      setGeneratedImages([]);
                      setPrompt("");
                    }}
                  >
                    🔄 New Image
                  </button>
                  <button
                    className="cac-action-btn secondary"
                    onClick={() =>
                      navigator.clipboard.writeText(
                        generatedImages[0]?.prompt || ""
                      )
                    }
                  >
                    📋 Copy Prompt
                  </button>
                  <button
                    className="cac-action-btn primary"
                    style={{ background: 'linear-gradient(135deg, #7c3aed, #db2777)' }}
                    onClick={() => {
                      setVideoFromImageUrl(img.imagePath);
                      setActiveTab('video');
                      setPrompt(img.prompt || '');
                      setTimeout(() => {
                        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }, 100);
                    }}
                  >
                    🎬 Make Video from this Image
                  </button>
                  <Tip id="makeVideoFromImage" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Carousel Output ── */}
        {activeTab === "image" && imageGenMode === 'carousel' && carouselImages.some(img => img !== null) && (
          <div
            ref={resultRef}
            className="cac-result-card cac-result-card--appear"
          >
            <div className="cac-result-header">
              <span>🎠 Your Carousel</span>
              <span style={{ fontSize: 12, color: 'var(--cac-muted)' }}>
                {carouselImages.filter(Boolean).length} / {carouselPrompts.filter(p => p.trim()).length} slides ready
              </span>
            </div>

            {/* Main slide viewer */}
            <div style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', background: '#f5f5ff', marginBottom: 12 }}>
              {carouselImages[carouselSlide] ? (
                <img
                  src={carouselImages[carouselSlide]!.imagePath}
                  alt={`Slide ${carouselSlide + 1}`}
                  style={{ width: '100%', maxHeight: 400, objectFit: 'contain', display: 'block', margin: '0 auto' }}
                />
              ) : (
                <div style={{ height: 180, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--cac-muted)', fontSize: 13 }}>
                  <span className="cac-btn-spinner" />Generating…
                </div>
              )}
              {/* Prev arrow */}
              {carouselSlide > 0 && (
                <button onClick={() => setCarouselSlide(s => s - 1)} style={{
                  position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)',
                  background: 'rgba(0,0,0,0.45)', border: 'none', color: '#fff',
                  borderRadius: '50%', width: 34, height: 34, cursor: 'pointer', fontSize: 18,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>‹</button>
              )}
              {/* Next arrow */}
              {carouselSlide < 2 && carouselPrompts[carouselSlide + 1]?.trim() && (
                <button onClick={() => setCarouselSlide(s => s + 1)} style={{
                  position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                  background: 'rgba(0,0,0,0.45)', border: 'none', color: '#fff',
                  borderRadius: '50%', width: 34, height: 34, cursor: 'pointer', fontSize: 18,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>›</button>
              )}
              {/* Dots */}
              <div style={{ position: 'absolute', bottom: 10, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 6 }}>
                {[0, 1, 2].map(i => carouselPrompts[i]?.trim() ? (
                  <div key={i} onClick={() => setCarouselSlide(i)} style={{
                    width: 8, height: 8, borderRadius: '50%', cursor: 'pointer',
                    background: carouselSlide === i ? '#fff' : 'rgba(255,255,255,0.45)',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.35)', transition: 'background 0.2s',
                  }} />
                ) : null)}
              </div>
            </div>

            {/* Caption */}
            {carouselImages[carouselSlide] && (
              <p style={{ fontSize: 11.5, color: 'var(--cac-muted)', marginBottom: 12, padding: '0 2px', fontStyle: 'italic' }}>
                {carouselImages[carouselSlide]!.prompt}
              </p>
            )}

            {/* Thumbnail strip */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
              {[0, 1, 2].map(i => carouselPrompts[i]?.trim() ? (
                <div key={i} onClick={() => setCarouselSlide(i)} style={{
                  flex: 1, aspectRatio: '1', borderRadius: 8, overflow: 'hidden',
                  border: `2px solid ${carouselSlide === i ? 'var(--cac-accent)' : 'var(--cac-border)'}`,
                  cursor: 'pointer', background: '#f5f5ff', transition: 'border-color 0.2s',
                }}>
                  {carouselImages[i] ? (
                    <img src={carouselImages[i]!.imagePath} alt={`Slide ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                      {carouselProgress === i + 1
                        ? <span className="cac-btn-spinner" style={{ width: 14, height: 14 }} />
                        : <span style={{ fontSize: 10, color: 'var(--cac-muted)' }}>Slide {i + 1}</span>}
                    </div>
                  )}
                </div>
              ) : null)}
            </div>

            {/* Actions */}
            <div className="cac-result-actions" style={{ flexWrap: 'wrap' }}>
              {carouselImages.map((img, i) => img ? (
                <button key={i} className="cac-action-btn primary" onClick={() => handleDownloadImage(img.imagePath, img.id)} style={{ fontSize: 12 }}>
                  📥 Slide {i + 1}
                </button>
              ) : null)}
              <button className="cac-action-btn primary" style={{ background: 'linear-gradient(135deg, #7c3aed, #db2777)', fontSize: 12 }}
                onClick={() => {
                  const active = carouselImages[carouselSlide];
                  if (!active) return;
                  setVideoFromImageUrl(active.imagePath);
                  setActiveTab('video' as Tab);
                  setPrompt(active.prompt || '');
                  setTimeout(() => { resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 100);
                }}
                disabled={!carouselImages[carouselSlide]}
              >🎬 Animate Slide {carouselSlide + 1}</button>
              <button className="cac-action-btn secondary" onClick={() => {
                setCarouselImages([null, null, null]);
                setCarouselPrompts(["", "", ""]);
                setCarouselFiles([null, null, null]);
                setCarouselPreviews([null, null, null]);
                setCarouselSlide(0);
              }}>🔄 New Carousel</button>
            </div>
          </div>
        )}

        {/* ── Video Job Card ── */}
        {activeTab === "video" && currentVideoJob && (
          <div
            ref={resultRef}
            className="cac-result-card cac-result-card--appear"
          >
            <div className="cac-result-header">
              <span>🎬 Generation #{currentVideoJob.id}</span>
              <span
                className={`cac-status-badge cac-status-${currentVideoJob.status.toLowerCase()}`}
              >
                {currentVideoJob.status === "PENDING" && "⏳ Queued"}
                {currentVideoJob.status === "PROCESSING" && "⚙️ Generating"}
                {currentVideoJob.status === "COMPLETED" && "✅ Ready"}
                {currentVideoJob.status === "FAILED" && "❌ Failed"}
              </span>
            </div>

            {(currentVideoJob.status === "PENDING" ||
              currentVideoJob.status === "PROCESSING") && (
              <div className="cac-job-inline-processing">
                <div className="cac-job-spinner" />
                <p>
                  {currentVideoJob.status === "PENDING"
                    ? "Queued — starting soon…"
                    : "Generating… usually 30–120 sec."}
                </p>
              </div>
            )}

      {currentVideoJob.status === "COMPLETED" && currentVideoJob.videoUrl && (
        <>
          <video
            controls
            autoPlay
            loop
            src={currentVideoJob.videoUrl}
            className="cac-result-video"
          />
          <div className="cac-result-actions">
            <a className="cac-action-btn primary" href={currentVideoJob.videoUrl} download={`scenith-video-${currentVideoJob.id}.mp4`} target="_blank" rel="noopener noreferrer">
              📥 Download MP4
            </a>
            <a className="cac-action-btn primary" href="https://scenith.in/tools/add-subtitles-to-videos" target="_blank" rel="noopener noreferrer" style={{ background: 'linear-gradient(135deg, #7c3aed, #db2777)' }}>
              💬 Add Subtitles
            </a>
            <button
              className="cac-action-btn secondary"
              onClick={() => {
                setCurrentVideoJob(null);
                setPrompt("");
              }}
            >
              🔄 New Video
            </button>
          </div>
          <div className="cac-upsell-strip">
            <span>Love this? Get more with Premium credits ✨</span>
            <a href="/pricing">View Plans →</a>
          </div>
        </>
      )}

            {currentVideoJob.status === "FAILED" && (
              <div className="cac-error">
                <div style={{ marginBottom: 4 }}>
                  ⚠️ <strong>The AI model ran into an issue</strong> — this issue is from model's end, not Scenith.
                </div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>
                  {currentVideoJob.errorMessage
                    ? `Model error: ${currentVideoJob.errorMessage}`
                    : "The model returned an unexpected response. Your credits have been refunded."}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Demo Images Marquee (shown on image tab) ── */}
        {activeTab === "image" && demoImages.length > 0 && generatedImages.length === 0 && !isGeneratingImage && (
          <div style={{ marginBottom: 24, overflow: 'hidden' }}>
            <p style={{
              textAlign: 'center', fontSize: 12, color: 'var(--cac-text-2)',
              marginBottom: 10,
              background: 'rgba(99,85,220,0.06)', border: '1px solid rgba(99,85,220,0.15)',
              borderRadius: 8, padding: '6px 14px', display: 'inline-block',
            }}>
              🔓 Images from <strong style={{ color: 'var(--cac-accent)' }}>Free plan</strong> users ·
              🔒 <strong style={{ color: 'var(--cac-accent)' }}>Premium</strong> users' media is private
            </p>
            {(() => {
              const row1 = demoImages.slice(0, Math.ceil(demoImages.length / 2));
              const row2 = demoImages.slice(Math.ceil(demoImages.length / 2));
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[row1, row2].map((row, ri) => (
                    <div key={ri} style={{ display: 'flex', gap: 10, animation: `${ri === 0 ? 'cac-scroll-left' : 'cac-scroll-right'} ${row.length * 12}s linear infinite`, width: 'max-content' }}>
                      {[...row, ...row].map((src, i) => (
                        <div key={i} style={{
                          width: 160, height: 160, borderRadius: 12, overflow: 'hidden', flexShrink: 0,
                          border: '1px solid var(--cac-border-soft)',
                          background: 'rgba(99,85,220,0.06)',
                          contain: 'layout paint size',
                          aspectRatio: '1 / 1',
                        }}>
                          <img
                            src={src}
                            alt="AI generated"
                            loading={i < 4 ? 'eager' : 'lazy'}
                            decoding={i < 4 ? 'sync' : 'async'}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}
        {/* ── Demo Videos Strip (shown on video tab) ── */}
        {activeTab === "video" && demoVideos.length > 0 && !currentVideoJob && !isGeneratingVideo && (
          <div style={{ marginBottom: 24 }}>
            <p style={{
              textAlign: 'center', fontSize: 12, color: 'var(--cac-text-2)',
              marginBottom: 10,
              background: 'rgba(99,85,220,0.06)', border: '1px solid rgba(99,85,220,0.15)',
              borderRadius: 8, padding: '6px 14px', display: 'inline-block',
            }}>
              🔓 Videos from <strong style={{ color: 'var(--cac-accent)' }}>Free plan</strong> users ·
              🔒 <strong style={{ color: 'var(--cac-accent)' }}>Premium</strong> users' media is private
            </p>
            <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, scrollSnapType: 'x mandatory', scrollbarWidth: 'thin', scrollbarColor: 'var(--cac-border) transparent' }}>
              {demoVideos.map((url, i) => (
                <div key={i} style={{ flexShrink: 0, scrollSnapAlign: 'start', width: 220, borderRadius: 14, overflow: 'hidden', border: '1px solid var(--cac-border)', background: '#000', position: 'relative' }}>
                  <video src={url} loop muted playsInline preload="none" style={{ width: '100%', height: 160, objectFit: 'cover', display: 'block' }}
                    onMouseEnter={e => (e.currentTarget as HTMLVideoElement).play()}
                    onMouseLeave={e => { const v = e.currentTarget as HTMLVideoElement; v.pause(); v.currentTime = 0; }}
                  />
                  <div style={{ position: 'absolute', bottom: 6, left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,0.6)', borderRadius: 999, padding: '2px 8px', fontSize: 10, color: '#fff', whiteSpace: 'nowrap' }}>
                    🎬 Sample {i + 1}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}        

         </main>
      </StudioShell>
      </div>{/* end cac-dark-zone */}

      {/* ── Light zone: upsell + SEO ── */}
      <div className="cac-seo-zone">
      <main className="cac-seo-main">

        {/* ── Upsell Banner ── */}
        {isLoggedIn && (
          <div className="cac-upsell-banner">
            <div className="cac-upsell-inner">
              <div>
                <strong>Need more credits?</strong>
                <span>
                  {" "}
                  Creator Lite gives you 1,200 credits/mo for voice, image & video — just
                  ₹999/mo.
                </span>
              </div>
              <a href="/pricing" className="cac-upsell-btn">
                Upgrade →
              </a>
            </div>
          </div>
        )}

       </main>
      </div>{/* end cac-seo-zone */}

      {/* ── Login Modal ── */}
      <AnimatePresence>
        {showLoginModal && (
          <motion.div
            className="cac-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowLoginModal(false);
            }}
          >
            <motion.div
              className="cac-modal"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
            >
              <button
                className="cac-modal-close"
                onClick={() => setShowLoginModal(false)}
              >
                <FaTimes size={12} />
              </button>
              <h2 className="cac-modal-title">SCENITH</h2>
              <p className="cac-modal-sub">
                Login to generate AI content for free
              </p>
              {loginError && (
                <div className="cac-error" style={{ marginBottom: 12 }}>
                  ⚠️ {loginError}
                </div>
              )}
              {isLoggingIn && (
                <div style={{ textAlign: "center", margin: "16px 0" }}>
                  <div className="cac-spinner" />
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  handleLogin(
                    fd.get("email") as string,
                    fd.get("password") as string
                  );
                }}
              >
                <input
                  name="email"
                  type="email"
                  className="cac-input"
                  placeholder="Email address"
                  required
                  disabled={isLoggingIn}
                />
                <input
                  name="password"
                  type="password"
                  className="cac-input"
                  placeholder="Password"
                  required
                  disabled={isLoggingIn}
                />
                <button
                  type="submit"
                  className="cac-generate-btn"
                  disabled={isLoggingIn}
                  style={{ width: "100%", marginTop: 4 }}
                >
                  {isLoggingIn ? "Logging in…" : "Login"}
                </button>
              </form>
              <div className="cac-modal-divider">OR</div>
              <div
                id="cac-google-btn"
                style={{ display: "flex", justifyContent: "center" }}
              />
              <p className="cac-modal-link">
                New to Scenith?{" "}
                <a href="/signup" className="cac-link">
                  Create account →
                </a>
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Free Video Limit Modal ── */}
      <AnimatePresence>
        {showFreeVideoModal && (
          <motion.div
            className="cac-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowFreeVideoModal(false);
            }}
          >
            <motion.div
              className="cac-modal"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
            >
              <button
                className="cac-modal-close"
                onClick={() => setShowFreeVideoModal(false)}
              >
                <FaTimes size={12} />
              </button>
              <div style={{ textAlign: "center", padding: "8px 0 16px" }}>
                {/* Model logos strip */}
                <div style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  gap: 10, flexWrap: 'wrap', marginBottom: '30px'
                }}>
                  {[
                    { key: 'WAN_2_5',          label: 'Wan 2.5'   },
                    { key: 'KLING_3_0_PRO',    label: 'Kling 3.0' },
                    { key: 'VEO_3_1_FAST',     label: 'Veo 3.1'   },
                    { key: 'HAILUO_02_PRO',    label: 'Hailuo'    },
                    { key: 'LUMA_RAY_3_1',     label: 'Luma Ray'  },
                    { key: 'COSMOS_PREDICT_2_5', label: 'Cosmos'  },
                  ].map(m => (
                    <div key={m.key} style={{
                      display: 'flex', alignItems: 'center', gap: 5,
                      padding: '4px 10px', borderRadius: 999,
                      background: 'rgba(99,85,220,0.07)',
                      border: '1px solid rgba(99,85,220,0.15)',
                      fontSize: 11, fontWeight: 600, color: 'var(--cac-text-2)',
                    }}>
                      <ModelLogo modelKey={m.key} size={14} />
                      {m.label}
                    </div>
                  ))}
                </div>
                <h2 className="cac-modal-title">Unlock AI Video</h2>
                <p className="cac-modal-sub">
                  Video generation is for paid users only. Pick any plan to start.
                </p>
                
                {/* Spark plan temptation */}
                <div style={{
                  margin: '16px 0 4px',
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: 'linear-gradient(135deg, rgba(99,85,220,0.08), rgba(139,92,246,0.06))',
                  border: '1.5px solid rgba(99,85,220,0.20)',
                  textAlign: 'left',
                }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--cac-accent)', marginBottom: 6 }}>
                    ✨ Start with Spark — from just ₹99/$1.99
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--cac-text-2)', lineHeight: 1.6 }}>
                    The <strong style={{ color: 'var(--cac-text)' }}>Spark plan</strong> gives you
                    <strong style={{ color: 'var(--cac-text)' }}> 100 credits</strong> — enough to generate
                    <strong style={{ color: 'var(--cac-accent)' }}> 4 AI videos</strong> instantly.
                  </div>
                </div>
              </div>
              <a
                href="/pricing"
                className="cac-generate-btn"
                style={{
                  display: "block",
                  textAlign: "center",
                  textDecoration: "none",
                  width: "100%",
                }}
                onClick={() => setShowFreeVideoModal(false)}
              >
                Unlock AI Video — from ₹99 / $1.99 →
              </a>
              <button
                onClick={() => setShowFreeVideoModal(false)}
                style={{
                  display: "block",
                  width: "100%",
                  marginTop: 10,
                  background: "none",
                  border: "none",
                  color: "var(--cac-muted)",
                  fontSize: 12,
                  cursor: "pointer",
                  textDecoration: "underline",
                }}
              >
                Maybe later
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>     

    </div>
    <button
      className="cac-darkmode-fab"
      onClick={() => setDarkMode((d) => !d)}
      aria-label="Toggle dark mode"
    >
      {darkMode ? <FaSun size={14} /> : <FaMoon size={14} />}
    </button>

    {/* ── Image Upgrade Modal ── */}
      <AnimatePresence>
        {showImageUpgradeModal && (
          <motion.div
            className="cac-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowImageUpgradeModal(false);
            }}
          >
            <motion.div
              className="cac-modal"
              initial={{ scale: 0.92, opacity: 0, y: 16 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.92, opacity: 0, y: 16 }}
              transition={{ duration: 0.18 }}
              style={{ maxWidth: 340, width: '100%', padding: 'clamp(18px, 5vw, 28px) clamp(16px, 5vw, 24px) 22px' }}
            >
              <button className="cac-modal-close" onClick={() => setShowImageUpgradeModal(false)}>
                <FaTimes size={11} />
              </button>

              {/* Icon + headline */}
              <div style={{ textAlign: 'center', marginBottom: 16 }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>🖼️</div>
                <h2 style={{ fontFamily: 'inherit', fontSize: 17, fontWeight: 800, color: 'var(--cac-text)', marginBottom: 6, lineHeight: 1.3 }}>
                  You're leaving quality on the table
                </h2>
                <p style={{ fontSize: 12.5, color: 'var(--cac-muted)', lineHeight: 1.6, margin: 0 }}>
                  You've got access to <strong style={{ color: 'var(--cac-accent)' }}>better models</strong> — upgrade at just{' '}
                  <strong style={{ color: 'var(--cac-accent)' }}>₹99 / $1.99</strong> and generate with Nano Banana, Seedream, FLUX &amp; more.
                </p>
              </div>

              {/* Model pills */}
              <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 18 }}>
                {[
                  { key: 'NANO_BANANA_3', label: 'Nano Banana 3' },
                  { key: 'NANO_BANANA_PRO', label: 'Nano Banana Pro ✨' },
                  { key: 'SEEDREAM_5_5', label: 'Seedream 5.5' },
                  { key: 'FLUX_3_1_FAST', label: 'FLUX 3.1' },
                ].map(m => (
                  <div key={m.key} style={{
                    display: 'flex', alignItems: 'center', gap: 4,
                    padding: '3px 9px', borderRadius: 999,
                    background: m.key === 'NANO_BANANA_PRO'
                      ? 'linear-gradient(135deg, rgba(99,85,220,0.12), rgba(139,92,246,0.12))'
                      : 'rgba(99,85,220,0.07)',
                    border: m.key === 'NANO_BANANA_PRO'
                      ? '1px solid rgba(99,85,220,0.35)'
                      : '1px solid rgba(99,85,220,0.18)',
                    fontSize: 11, fontWeight: 700, color: 'var(--cac-accent)',
                  }}>
                    <ModelLogo modelKey={m.key} size={12} />
                    {m.label}
                  </div>
                ))}
              </div>

              {/* Primary CTA */}
              
              <a  href="/pricing"
                className="cac-generate-btn"
                style={{
                  display: 'block', textAlign: 'center', textDecoration: 'none',
                  width: '100%', marginBottom: 10, fontSize: 14, fontWeight: 800,
                  padding: '13px 16px',
                }}
                onClick={() => setShowImageUpgradeModal(false)}
              >
                ✨ Unlock Better Models — from ₹99 / $1.99
              </a>

              {/* Secondary — continue with Stability */}
              <button
                onClick={() => {
                  setShowImageUpgradeModal(false);
                  handleGenerateImage(true);
                }}
                style={{
                  display: 'block', width: '100%',
                  background: 'none', border: 'none',
                  color: 'var(--cac-muted)', fontSize: 12,
                  cursor: 'pointer', textDecoration: 'underline',
                  padding: '4px 0',
                }}
              >
                Continue with Stability Core
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    {isLoggedIn && userProfile?.role === "BASIC" && (
      <div className="cac-floating-cta">
        <a href="/pricing" className="cac-floating-btn">
          ⚡ <strong>Get More Credits</strong>
          <small>from ₹99 · Spark gives 100 cr</small>
        </a>
      </div>
    )}
    {/* ── Voice → Video upsell modal ── */}
    <AnimatePresence>
      {showVoiceToVideoModal && (
        <motion.div
          className="cac-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowVoiceToVideoModal(false); }}
        >
          <motion.div
            className="cac-modal"
            initial={{ scale: 0.92, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.92, opacity: 0, y: 16 }}
            transition={{ duration: 0.18 }}
            style={{ maxWidth: 360, width: '100%', padding: 'clamp(18px, 5vw, 28px)' }}
          >
            <button className="cac-modal-close" onClick={() => setShowVoiceToVideoModal(false)}>
              <FaTimes size={11} />
            </button>
            <div style={{ textAlign: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>🎬</div>
              <h2 style={{ fontFamily: 'inherit', fontSize: 16, fontWeight: 800, color: 'var(--cac-text)', marginBottom: 6, lineHeight: 1.3 }}>
                Turn this into a video?
              </h2>
              <p style={{ fontSize: 12.5, color: 'var(--cac-muted)', lineHeight: 1.6, margin: 0 }}>
                Your voice is ready — now pair it with AI video. One click to switch over with your script pre-filled.
              </p>
            </div>
            <button
              className="cac-generate-btn"
              style={{ width: '100%', justifyContent: 'center', marginBottom: 10, fontSize: 14 }}
              onClick={() => {
                const videoPrompt = `Make video narration with a model speaking this script: "${prompt}"`;
                setShowVoiceToVideoModal(false);
                setActiveTab('video');
                setPrompt(videoPrompt);
              }}
            >
              🎬 Yes, Make a Video →
            </button>
            <button
              onClick={() => setShowVoiceToVideoModal(false)}
              style={{
                display: 'block', width: '100%', background: 'none',
                border: 'none', color: 'var(--cac-muted)', fontSize: 12,
                cursor: 'pointer', textDecoration: 'underline', padding: '4px 0',
              }}
            >
              No thanks, I'm done
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>    
  </>        
  );
};

export default CreateAIContentClient;