import fs from "fs";
import path from "path";
import { XMLParser } from "fast-xml-parser";

const PRIMARY_RSS_URL = "https://rss.libsyn.com/shows/34195/destinations/79079.xml";
const FALLBACK_RSS_URL = "https://comedybutton.libsyn.com/rss";

function parseDurationSeconds(durationStr: string): number {
  if (!durationStr) return 3600;
  const parts = String(durationStr).split(":").map(Number);
  if (parts.length === 3) {
    return (parts[0] * 3600) + (parts[1] * 60) + (parts[2] || 0);
  } else if (parts.length === 2) {
    return (parts[0] * 60) + (parts[1] || 0);
  }
  const parsed = parseInt(durationStr, 10);
  return isNaN(parsed) ? 3600 : parsed;
}

async function generateStaticData() {
  console.log("Fetching live Libsyn RSS feed...");
  let xmlText = "";
  try {
    const res = await fetch(PRIMARY_RSS_URL, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        "Accept": "application/rss+xml, application/xml, text/xml"
      },
      signal: AbortSignal.timeout(12000),
    });
    if (res.ok) {
      xmlText = await res.text();
    } else {
      throw new Error(`Primary returned HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn("Primary failed, attempting fallback:", err);
    try {
      const fb = await fetch(FALLBACK_RSS_URL, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(12000),
      });
      if (!fb.ok) {
        throw new Error(`Fallback returned HTTP ${fb.status}`);
      }
      xmlText = await fb.text();
    } catch (fbErr) {
      const outputDir = path.join(process.cwd(), "public", "data");
      const metaPath = path.join(outputDir, "info.json");
      const episodesPath = path.join(outputDir, "episodes.json");
      if (fs.existsSync(metaPath) && fs.existsSync(episodesPath)) {
        console.warn("RSS feeds unreachable during build; preserving existing static dataset.", fbErr);
        return;
      }
      throw fbErr;
    }
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    cdataPropName: "__cdata"
  });

  const parsed = parser.parse(xmlText);
  const channel = parsed.rss?.channel || {};
  const rawItems = Array.isArray(channel.item) ? channel.item : [channel.item].filter(Boolean);

  console.log(`Parsed ${rawItems.length} episodes from feed.`);

  const episodes = rawItems.map((item: any, index: number) => {
    const rawTitle = typeof item.title === "object" ? item.title.__cdata || item.title["#text"] || "" : String(item.title || "");
    const title = rawTitle.trim();

    const epNumMatch = title.match(/Episode\s*:?\s*(\d+)/i) || title.match(/Episdoe\s*:?\s*(\d+)/i);
    const episodeNumber = epNumMatch ? parseInt(epNumMatch[1], 10) : undefined;

    const lowerTitle = title.toLowerCase();
    const isSpecial = lowerTitle.includes("special") || lowerTitle.includes("anniversary") || lowerTitle.includes("message");
    const isCommentary = lowerTitle.includes("commentary");
    const isBonus = isSpecial || isCommentary || lowerTitle.includes("bonus") || lowerTitle.includes("patreon") || lowerTitle.includes("sneak preview") || lowerTitle.includes("minisode") || !episodeNumber;

    let category = "Full Episode";
    if (isCommentary) category = "Audio Commentary";
    else if (isSpecial) category = "Special Event";
    else if (lowerTitle.includes("patreon") || lowerTitle.includes("preview")) category = "Patreon Exclusive";
    else if (lowerTitle.includes("best of")) category = "Best Of Collection";

    let audioUrl = "";
    if (item.enclosure && item.enclosure["@_url"]) {
      audioUrl = item.enclosure["@_url"];
    }

    const guid = typeof item.guid === "object" ? item.guid["#text"] || item.guid.__cdata || "" : String(item.guid || `ep-${index}`);
    const id = `ep-${rawItems.length - index}`;
    const duration = String(item["itunes:duration"] || "01:00:00");

    let rawDesc = item["content:encoded"] || item.description || "";
    if (typeof rawDesc === "object") {
      rawDesc = rawDesc.__cdata || rawDesc["#text"] || "";
    }
    const descriptionHtml = String(rawDesc);
    const description = descriptionHtml.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();

    let imageUrl = "https://static.libsyn.com/p/assets/4/b/9/9/4b995a114aac0a5b/ComedyButton-2015-iTunes-icon-1400x1400.jpg";
    if (item["itunes:image"] && item["itunes:image"]["@_href"]) {
      imageUrl = item["itunes:image"]["@_href"];
    }

    const fullText = `${title} ${description}`.toLowerCase();
    const isAnthonyEra = (episodeNumber !== undefined && episodeNumber >= 1 && episodeNumber <= 127) ||
      fullText.includes("anthony gallegos") || fullText.includes("anthony returns") || fullText.includes("anthony is back");
    const isKristinEra = (episodeNumber !== undefined && episodeNumber >= 312 && episodeNumber <= 550) ||
      fullText.includes("kristin") || fullText.includes("kirsten") || fullText.includes("van de yar");

    let hostEra: 'anthony' | 'transition' | 'kristin' | 'finale' | 'special' = 'transition';
    if (isBonus || isSpecial) hostEra = 'special';
    else if (episodeNumber !== undefined && episodeNumber >= 500 && episodeNumber <= 550) hostEra = 'finale';
    else if (isKristinEra) hostEra = 'kristin';
    else if (isAnthonyEra) hostEra = 'anthony';

    const KNOWN_GUEST_NAMES = [
      "Jared Petty", "Jack DeVries", "Marty Sliva", "Mike Drucker", "Zach Ryan",
      "Mitch Dyer", "Anthony Carboni", "Brandon Hunt", "Andrew Goldfarb", "Bill Zoeker",
      "Dan Ryckert", "Adam Sessler", "Danny Tamberelli", "Colin Moriarty", "Greg Miller",
      "Alanah Pearce", "Seth Macy", "Nick Robinson"
    ];
    const detectedGuests: string[] = [];
    for (const g of KNOWN_GUEST_NAMES) {
      if (new RegExp(`\\b${g}\\b`, "i").test(fullText)) {
        detectedGuests.push(g);
      }
    }
    if (episodeNumber && episodeNumber > 130 && (fullText.includes("anthony gallegos") || fullText.includes("anthony returns"))) {
      if (!detectedGuests.includes("Anthony Gallegos (Guest Return)")) {
        detectedGuests.push("Anthony Gallegos (Guest Return)");
      }
    }

    return {
      id,
      guid,
      title,
      episodeNumber,
      pubDate: item.pubDate || "",
      audioUrl,
      duration,
      description,
      descriptionHtml,
      link: item.link || "https://comedybutton.libsyn.com/",
      imageUrl,
      isBonus,
      isSpecial,
      category,
      hostEra,
      detectedGuests
    };
  });

  const meta = {
    title: "The Comedy Button",
    description: "Prepare for some of the most insane rambling about everything from life, to sex, to what passes for 21st-century Internet culture. Your aural canals are ours, and we're filling them with nonsense -- courtesy of hosts Brian Altano, Scott Bromley, Ryan Scott, Max Scoville, and Kristin Van De Yar.",
    link: "https://comedybutton.libsyn.com/",
    imageUrl: "https://static.libsyn.com/p/assets/4/b/9/9/4b995a114aac0a5b/ComedyButton-2015-iTunes-icon-1400x1400.jpg",
    author: "Brian Altano, Scott Bromley, Anthony Gallegos, Ryan Scott, Max Scoville, Kristin Van De Yar",
    totalEpisodes: episodes.length,
    lastBuildDate: channel.lastBuildDate || new Date().toISOString(),
    hosts: [
      "Brian Altano",
      "Scott Bromley",
      "Anthony Gallegos",
      "Ryan Scott",
      "Max Scoville",
      "Kristin Van De Yar"
    ]
  };

  const outputDir = path.join(process.cwd(), "public", "data");
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const metaPath = path.join(outputDir, "info.json");
  const episodesPath = path.join(outputDir, "episodes.json");

  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  fs.writeFileSync(episodesPath, JSON.stringify({ total: episodes.length, episodes }, null, 2));

  console.log(`Generated static dataset successfully: ${metaPath} and ${episodesPath}`);
}

const XBUTTON_RSS_URL = "https://anchor.fm/s/11889c538/podcast/rss";

async function generateXButtonStaticData() {
  console.log("Fetching live X Button RSS feed...");
  const outputDir = path.join(process.cwd(), "public", "data");
  const metaPath = path.join(outputDir, "xbutton-info.json");
  const episodesPath = path.join(outputDir, "xbutton-episodes.json");

  let xmlText = "";
  try {
    const res = await fetch(XBUTTON_RSS_URL, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
        "Accept": "application/rss+xml, application/xml, text/xml"
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`X Button RSS returned HTTP ${res.status}`);
    xmlText = await res.text();
  } catch (err) {
    if (fs.existsSync(metaPath) && fs.existsSync(episodesPath)) {
      console.warn("X Button RSS unreachable during build; preserving existing static dataset.", err);
      return;
    }
    console.warn("X Button RSS unreachable and no cached static dataset exists; skipping:", err);
    return;
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    cdataPropName: "__cdata"
  });

  const parsed = parser.parse(xmlText);
  const channel = parsed.rss?.channel || {};
  const rawItems = Array.isArray(channel.item) ? channel.item : [channel.item].filter(Boolean);
  const channelArtwork =
    (channel["itunes:image"] && channel["itunes:image"]["@_href"]) ||
    "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/46966494/46966494-1792282561818-4d3cd9cad543d.jpg";

  const episodes = rawItems.map((item: any, index: number) => {
    const rawTitle = typeof item.title === "object" ? item.title.__cdata || item.title["#text"] || "" : String(item.title || "");
    const title = rawTitle.trim();
    const epNumMatch = title.match(/X\s*Button\s*#?0*(\d+)/i) || title.match(/Episode\s*:?\s*(\d+)/i);
    const episodeNumber = epNumMatch ? parseInt(epNumMatch[1], 10) : undefined;
    const duration = String(item["itunes:duration"] || "01:00:00");
    let rawDesc = item["content:encoded"] || item.description || "";
    if (typeof rawDesc === "object") {
      rawDesc = rawDesc.__cdata || rawDesc["#text"] || "";
    }
    const descriptionHtml = String(rawDesc);
    const description = descriptionHtml.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
    const imageUrl = (item["itunes:image"] && item["itunes:image"]["@_href"]) || channelArtwork;
    const guid = typeof item.guid === "object" ? item.guid["#text"] || item.guid.__cdata || "" : String(item.guid || `xb-${index}`);

    return {
      id: `xb-${rawItems.length - index}`,
      guid,
      showId: "x-button",
      title,
      episodeNumber,
      pubDate: item.pubDate || "",
      audioUrl: item.enclosure?.["@_url"] || "",
      duration,
      durationSeconds: parseDurationSeconds(duration),
      description,
      descriptionHtml,
      link: item.link || "https://youtube.com/@xbuttonshow",
      imageUrl,
      isBonus: false,
      isSpecial: false,
      category: "Video Game Podcast",
      detectedGuests: []
    };
  });

  const meta = {
    showId: "x-button",
    title: "The X Button",
    description: "A weekly show from Brian Altano, Max Scoville & Seth Macy about video games of all shapes and sizes on anything with an X Button: console, handheld, PC and BEYOND!",
    link: "https://podcastaddict.com/podcast/the-x-button-video-game-podcast/7320217",
    youtubeUrl: "https://youtube.com/@xbuttonshow",
    imageUrl: channelArtwork,
    author: "Brian Altano, Max Scoville & Seth Macy",
    totalEpisodes: episodes.length,
    lastBuildDate: channel.lastBuildDate || new Date().toISOString(),
    hosts: ["Brian Altano", "Max Scoville", "Seth Macy"]
  };

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  fs.writeFileSync(episodesPath, JSON.stringify({ showId: "x-button", total: episodes.length, episodes }, null, 2));
  console.log(`Generated X Button static dataset (${episodes.length} episodes): ${metaPath} and ${episodesPath}`);
}

Promise.all([generateStaticData(), generateXButtonStaticData()]).catch((err) => {
  console.error("Static data generation failed:", err);
  process.exit(1);
});
