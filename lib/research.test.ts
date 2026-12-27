import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseResearch } from "./research.ts";

function sample() {
  return {
    intro: "Research index.",
    disclosure: "Independent, AI-assisted work.",
    programs: [
      {
        id: "avd-ops",
        title: "avd-ops",
        subtitle: "Independent research program.",
        summary: "Umbrella summary.",
        links: [{ label: "avd-ops.dev", href: "https://avd-ops.dev/" }],
        tracks: [
          {
            id: "track-1",
            title: "Track one",
            artifact: "spec",
            artifactNote: "draft only",
            evidence: "none",
            summary: "Track summary.",
            links: [{ label: "Track spec", href: "https://example.com/spec" }],
          },
        ],
      },
    ],
    notesIntro: "Practitioner notes, not research claims.",
    notes: [
      {
        id: "note-1",
        title: "Note one",
        artifact: "reference",
        evidence: "no evaluation",
        summary: "Note summary.",
        links: [{ label: "Note link", href: "/projects" }],
      },
    ],
    methods: {
      statusLegend: {
        artifact: [{ label: "spec", meaning: "Written design." }],
        evidence: [{ label: "none", meaning: "No runs yet." }],
      },
      notes: [{ title: "Authorship", body: "AI-assisted." }],
      relatedWork: [{ label: "DSR", attribution: "Hevner et al. (2004)" }],
      replication: {
        body: "Get in touch.",
        linkLabel: "Contact",
        href: "/contact?topic=project",
      },
    },
  };
}

test("parses the checked-in content/research.json cleanly", () => {
  const raw = JSON.parse(readFileSync("content/research.json", "utf8"));
  const data = parseResearch(raw);
  assert.equal(data.programs.length, 1);
  assert.equal(data.programs[0].id, "avd-ops");
  assert.equal(data.programs[0].tracks.length, 3);
  assert.equal(data.notes.length, 3);
});

test("rejects invalid artifact or evidence enum values", () => {
  const badArtifact = sample();
  badArtifact.programs[0].tracks[0].artifact = "proven";
  assert.throws(() => parseResearch(badArtifact), /"artifact" must be one of/);

  const badEvidence = sample();
  badEvidence.programs[0].tracks[0].evidence = "validated";
  assert.throws(() => parseResearch(badEvidence), /"evidence" must be one of/);

  const badNoteArtifact = sample();
  badNoteArtifact.notes[0].artifact = "built";
  assert.throws(() => parseResearch(badNoteArtifact), /"artifact" must be one of/);
});

test("rejects unsafe links and duplicate link labels inside an item", () => {
  const badHref = sample();
  badHref.programs[0].links[0].href = "javascript:alert(1)";
  assert.throws(() => parseResearch(badHref), /"href" must start with https:\/\/ or \//);

  const dupLabel = sample();
  dupLabel.programs[0].tracks[0].links.push({
    label: "track spec",
    href: "https://example.com/other",
  });
  assert.throws(() => parseResearch(dupLabel), /duplicate link label/);
});

test("requires core fields and at least one program and track", () => {
  const missingIntro = sample() as Record<string, unknown>;
  delete missingIntro.intro;
  assert.throws(() => parseResearch(missingIntro), /"intro" is required/);

  const noTracks = sample();
  noTracks.programs[0].tracks = [];
  assert.throws(() => parseResearch(noTracks), /"tracks" must be a list with at least 1/);
});
