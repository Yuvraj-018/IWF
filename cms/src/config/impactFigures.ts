/**
 * One master set of impact figures (setting "impact_figures": { [id]: "5,000+" }), edited once in the
 * CMS (Site-wide › Impact Figures). Every page that shows the same kind of number reads it from here,
 * so Home, Outcomes, Get Involved, Media Hub, Annual Reports and the finance MIS never disagree.
 *
 * `aliases` are the older per-page fields ("settingKey.field", dotted for nested) that now follow the
 * master value. Keep this list identical to client/src/content/impactFigures.ts.
 */
export interface ImpactFigure {
  id: string;
  label: string;
  group: "Overall reach" | "People reached" | "Programme results";
  aliases: string[];
  /** Live database count that can stand in for (or check) the typed figure. */
  liveKey?: string;
}

export const IMPACT_FIGURES: ImpactFigure[] = [
  // Overall reach
  {
    id: "livesTouched",
    label: "Lives touched",
    group: "Overall reach",
    aliases: [
      "homepage_stats.livesTouched",
      "impact_stats.livesTouched",
      "getinvolved_stats.lives",
      "media_hub_stats.livesReached",
      "annual_reports_data.statsRibbon.livesImpacted",
    ],
  },
  {
    id: "villagesReached",
    label: "Villages reached",
    group: "Overall reach",
    aliases: [
      "homepage_stats.villagesReached",
      "impact_stats.villagesReached",
      "getinvolved_stats.villages",
      "annual_reports_data.statsRibbon.villagesCovered",
      "outcomes_settings.reach.villages",
    ],
  },
  {
    id: "districtsCovered",
    label: "Districts covered",
    group: "Overall reach",
    aliases: ["impact_stats.districtsCovered", "gallery_stats.districtsCovered", "outcomes_settings.reach.districts"],
  },
  {
    id: "activeProgrammes",
    label: "Active programmes",
    group: "Overall reach",
    aliases: [
      "homepage_stats.activePrograms",
      "impact_stats.ongoingPrograms",
      "annual_reports_data.statsRibbon.ongoingPrograms",
    ],
    liveKey: "activeProgrammes",
  },
  {
    id: "volunteers",
    label: "Volunteers",
    group: "Overall reach",
    aliases: ["impact_stats.volunteersCount", "getinvolved_stats.volunteers"],
  },
  {
    id: "partners",
    label: "Partners & supporters",
    group: "Overall reach",
    aliases: ["impact_stats.partnersCount", "annual_reports_data.statsRibbon.partnersSupporters"],
  },
  {
    id: "yearsOfService",
    label: "Years of service",
    group: "Overall reach",
    aliases: [
      "homepage_stats.yearsOfService",
      "impact_stats.yearsOfImpact",
      "annual_reports_data.statsRibbon.yearsOfImpact",
    ],
  },
  {
    id: "totalCumulativeImpact",
    label: "Total cumulative impact",
    group: "Overall reach",
    aliases: ["impact_stats.totalCumulativeImpact"],
  },
  { id: "fieldEvents", label: "Field events held", group: "Overall reach", aliases: ["media_hub_stats.fieldEvents"] },

  // People reached
  { id: "children", label: "Children reached", group: "People reached", aliases: ["demographic_stats.childrenCount"] },
  { id: "women", label: "Women reached", group: "People reached", aliases: ["demographic_stats.womenCount"] },
  { id: "youth", label: "Youth reached", group: "People reached", aliases: ["demographic_stats.youthCount"] },
  { id: "seniors", label: "Senior citizens reached", group: "People reached", aliases: ["demographic_stats.seniorCitizensCount"] },

  // Programme results
  {
    id: "studentsSupported",
    label: "Students supported",
    group: "Programme results",
    aliases: ["homepage_stats.studentsSupported", "getinvolved_stats.students", "sector_stats.educationChildren"],
  },
  { id: "schools", label: "Schools & learning centres", group: "Programme results", aliases: ["sector_stats.educationSchools"] },
  {
    id: "healthCamps",
    label: "Health camps",
    group: "Programme results",
    aliases: ["homepage_stats.healthCamps", "sector_stats.healthCamps"],
  },
  { id: "peopleTreated", label: "People given healthcare", group: "Programme results", aliases: ["sector_stats.healthPeople"] },
  { id: "patientsSupported", label: "Patients supported (critical care)", group: "Programme results", aliases: [] },
  { id: "partnerHospitals", label: "Partner hospitals", group: "Programme results", aliases: [] },
  { id: "womenEmpowered", label: "Women empowered", group: "Programme results", aliases: ["sector_stats.womenEmpowered"] },
  { id: "selfHelpGroups", label: "Self-help groups", group: "Programme results", aliases: ["sector_stats.selfHelpGroups"] },
  { id: "youthTrained", label: "Youth & women trained in skills", group: "Programme results", aliases: ["sector_stats.youthTrained"] },
  { id: "skillCentres", label: "Community skill centres", group: "Programme results", aliases: [] },
  { id: "treesPlanted", label: "Trees planted", group: "Programme results", aliases: ["sector_stats.treesPlanted"] },
  { id: "cleanWaterPoints", label: "Clean water points", group: "Programme results", aliases: ["sector_stats.cleanWaterPoints"] },
  { id: "reliefFamilies", label: "Families given relief", group: "Programme results", aliases: ["sector_stats.reliefFamilies"] },
  { id: "mealsServed", label: "Free meals served", group: "Programme results", aliases: [] },
  { id: "rationKits", label: "Ration kits distributed", group: "Programme results", aliases: [] },
];

type Obj = Record<string, any>;

function setPath(root: Obj, path: string[], value: string) {
  let node = root;
  for (let i = 0; i < path.length - 1; i++) {
    const k = path[i];
    node[k] = node[k] && typeof node[k] === "object" ? { ...node[k] } : {};
    node = node[k];
  }
  node[path[path.length - 1]] = value;
}

/**
 * Returns settings in which every aliased page field carries the master value (where one is saved).
 * Pages keep reading their own setting keys and automatically show the linked figure.
 */
export function applyImpactFigures<T extends Obj>(settings: T): T {
  const master = (settings as Obj).impact_figures as Record<string, string> | undefined;
  if (!master) return settings;
  const out: Obj = { ...settings };
  for (const fig of IMPACT_FIGURES) {
    const value = master[fig.id];
    if (value === undefined || value === null || String(value).trim() === "") continue;
    for (const alias of fig.aliases) {
      const [key, ...rest] = alias.split(".");
      out[key] = out[key] && typeof out[key] === "object" ? { ...out[key] } : {};
      setPath(out[key], rest, String(value).trim());
    }
  }
  return out as T;
}

/** Which website page each setting key belongs to (for "also shown on" hints). */
export const SETTING_PAGES: Record<string, string> = {
  homepage_stats: "Home",
  impact_stats: "Outcomes",
  demographic_stats: "Outcomes",
  outcomes_settings: "Outcomes",
  getinvolved_stats: "Get Involved",
  media_hub_stats: "Media Hub",
  gallery_stats: "Gallery",
  annual_reports_data: "Annual Reports",
  sector_stats: "Programmes",
};

/** The master figure that a page field ("settingKey.field") is linked to, if any. */
export function figureForField(settingKey: string, field: string): ImpactFigure | undefined {
  const path = `${settingKey}.${field}`;
  return IMPACT_FIGURES.find((f) => f.aliases.includes(path));
}

/** Pages that show a figure, e.g. ["Home", "Outcomes", "Get Involved"]. */
export function pagesForFigure(fig: ImpactFigure): string[] {
  const pages = fig.aliases.map((a) => SETTING_PAGES[a.split(".")[0]] || a.split(".")[0]);
  return [...new Set(pages)];
}

/** Value stored at a dotted alias path in the settings map. */
export function aliasValue(settings: Record<string, any>, alias: string): string {
  const parts = alias.split(".");
  let node: any = settings;
  for (const p of parts) node = node?.[p];
  return node === undefined || node === null ? "" : String(node).trim();
}
