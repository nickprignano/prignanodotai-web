import { reader } from "./content.ts";

// Checks content/research.json with explicit two-axis status enums and
// accessible link checks so bad edits fail the PR check with a clear message.

export const PROGRAM_ARTIFACTS = ["idea", "spec", "parked", "built", "deployed"] as const;
export const NOTE_ARTIFACTS = ["reference", "plan", "in use"] as const;
export const EVIDENCE_LEVELS = ["none", "pilot (n=1)", "measured", "replicated", "no evaluation"] as const;

export type ProgramArtifact = (typeof PROGRAM_ARTIFACTS)[number];
export type NoteArtifact = (typeof NOTE_ARTIFACTS)[number];
export type EvidenceLevel = (typeof EVIDENCE_LEVELS)[number];

export type ResearchLink = {
  label: string;
  href: string;
};

export type ResearchTrack = {
  id: string;
  title: string;
  artifact: ProgramArtifact;
  artifactNote: string | null;
  evidence: EvidenceLevel;
  summary: string;
  links: ResearchLink[];
};

export type ResearchProgram = {
  id: string;
  title: string;
  subtitle: string;
  summary: string;
  links: ResearchLink[];
  tracks: ResearchTrack[];
};

export type PractitionerNote = {
  id: string;
  title: string;
  artifact: NoteArtifact;
  evidence: EvidenceLevel;
  summary: string;
  links: ResearchLink[];
};

export type StatusLegendEntry = {
  label: string;
  meaning: string;
};

export type MethodNote = {
  title: string;
  body: string;
};

export type RelatedWorkItem = {
  label: string;
  attribution: string;
};

export type ResearchPageData = {
  intro: string;
  disclosure: string;
  programs: ResearchProgram[];
  notesIntro: string;
  notes: PractitionerNote[];
  methods: {
    statusLegend: {
      artifact: StatusLegendEntry[];
      evidence: StatusLegendEntry[];
    };
    notes: MethodNote[];
    relatedWork: RelatedWorkItem[];
    replication: {
      body: string;
      linkLabel: string;
      href: string;
    };
  };
};

function readHref(value: string, where: string): string {
  if (!/^(https:\/\/|\/)/.test(value)) {
    throw new Error(`${where}: "href" must start with https:// or /`);
  }
  return value;
}

function readLinks(raw: unknown, where: string): ResearchLink[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error(`${where}: "links" must be a non-empty list`);
  }
  const seen = new Set<string>();
  return raw.map((item, i) => {
    const r = reader(item, `${where} links[${i}]`);
    const label = r.need("label");
    const key = label.trim().toLowerCase();
    if (seen.has(key)) r.fail(`duplicate link label "${label}"`);
    seen.add(key);
    const href = readHref(r.need("href"), r.where);
    return { label, href };
  });
}

function readList<T>(raw: unknown, where: string, field: string, min: number, parse: (item: unknown, at: string) => T): T[] {
  if (!Array.isArray(raw) || raw.length < min) {
    throw new Error(`${where}: "${field}" must be a list with at least ${min} item(s)`);
  }
  return raw.map((item, i) => parse(item, `${where} ${field}[${i}]`));
}

export function parseResearch(raw: unknown): ResearchPageData {
  const root = reader(raw, "content/research.json");
  const intro = root.need("intro");
  const disclosure = root.need("disclosure");
  const notesIntro = root.need("notesIntro");

  const programs = readList(root.raw.programs, root.where, "programs", 1, (item, at) => {
    const p = reader(item, at);
    const id = p.need("id");
    const tracks = readList(p.raw.tracks, `${root.where} program "${id}"`, "tracks", 1, (tItem, tat) => {
      const t = reader(tItem, tat);
      const artifact = t.oneOf("artifact", PROGRAM_ARTIFACTS) ?? t.fail(`"artifact" is required`);
      const evidence = t.oneOf("evidence", EVIDENCE_LEVELS) ?? t.fail(`"evidence" is required`);
      return {
        id: t.need("id"),
        title: t.need("title"),
        artifact,
        artifactNote: t.str("artifactNote"),
        evidence,
        summary: t.need("summary"),
        links: readLinks(t.raw.links, t.where),
      };
    });
    return {
      id,
      title: p.need("title"),
      subtitle: p.need("subtitle"),
      summary: p.need("summary"),
      links: readLinks(p.raw.links, `${root.where} program "${id}"`),
      tracks,
    };
  });

  const notes = readList(root.raw.notes, root.where, "notes", 1, (item, at) => {
    const n = reader(item, at);
    const artifact = n.oneOf("artifact", NOTE_ARTIFACTS) ?? n.fail(`"artifact" is required`);
    const evidence = n.oneOf("evidence", EVIDENCE_LEVELS) ?? n.fail(`"evidence" is required`);
    return {
      id: n.need("id"),
      title: n.need("title"),
      artifact,
      evidence,
      summary: n.need("summary"),
      links: readLinks(n.raw.links, n.where),
    };
  });

  const methodsReader = reader(root.raw.methods, `${root.where} methods`);
  const legendReader = reader(methodsReader.raw.statusLegend, `${methodsReader.where}.statusLegend`);
  const readLegend = (field: string) =>
    readList(legendReader.raw[field], legendReader.where, field, 1, (item, at) => {
      const e = reader(item, at);
      return { label: e.need("label"), meaning: e.need("meaning") };
    });

  const methodNotes = readList(methodsReader.raw.notes, methodsReader.where, "notes", 1, (item, at) => {
    const e = reader(item, at);
    return { title: e.need("title"), body: e.need("body") };
  });

  const relatedWork = readList(methodsReader.raw.relatedWork, methodsReader.where, "relatedWork", 1, (item, at) => {
    const e = reader(item, at);
    return { label: e.need("label"), attribution: e.need("attribution") };
  });

  const rep = reader(methodsReader.raw.replication, `${methodsReader.where}.replication`);
  const replication = {
    body: rep.need("body"),
    linkLabel: rep.need("linkLabel"),
    href: readHref(rep.need("href"), rep.where),
  };

  return {
    intro,
    disclosure,
    programs,
    notesIntro,
    notes,
    methods: {
      statusLegend: {
        artifact: readLegend("artifact"),
        evidence: readLegend("evidence"),
      },
      notes: methodNotes,
      relatedWork,
      replication,
    },
  };
}
