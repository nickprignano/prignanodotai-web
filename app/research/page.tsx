import type { Metadata } from "next";
import researchFile from "@/content/research.json";
import { parseResearch, type ResearchLink } from "@/lib/research";
import { SITE } from "@/lib/site";
import SiteHeader from "../site-header";
import SiteFooter from "../site-footer";

const research = parseResearch(researchFile);

const title = `Research — ${SITE.name}`;
const description = `Independent AI and virtual-desktop research by ${SITE.name}, with honest status labels and links out to avd-ops.dev.`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/research" },
  openGraph: { type: "website", siteName: SITE.name, title, description, url: "/research", images: SITE.image },
  twitter: { card: "summary_large_image", title, description, images: SITE.image },
};

function LinkList({ links }: { links: ResearchLink[] }) {
  return (
    <ul className="research-links" role="list">
      {links.map((link) => (
        <li key={link.href + link.label}>
          <a href={link.href}>{link.label}</a>
        </li>
      ))}
    </ul>
  );
}

function StatusBadges({
  artifact,
  artifactNote,
  evidence,
}: {
  artifact: string;
  artifactNote?: string | null;
  evidence: string;
}) {
  return (
    <div className="research-status">
      <div className="research-badges">
        <span className="research-badge research-badge-artifact">
          <span className="research-badge-key">Artifact:</span> {artifact}
        </span>
        <span className="research-badge research-badge-evidence">
          <span className="research-badge-key">Evidence:</span> {evidence}
        </span>
      </div>
      {artifactNote && <p className="research-artifact-note">{artifactNote}</p>}
    </div>
  );
}

export default function Research() {
  return (
    <main className="research">
      <SiteHeader current="research" />

      <header className="research-head">
        <h1>Research</h1>
        <p>{research.intro}</p>
      </header>

      <aside className="research-disclosure" aria-label="Scope and disclosure">
        <p>{research.disclosure}</p>
      </aside>

      <section className="research-section">
        <h2 className="section-heading">Research program</h2>
        {research.programs.map((program) => (
          <article key={program.id} className="research-program">
            <header className="research-program-head">
              <h3>{program.title}</h3>
              <p className="research-subtitle">{program.subtitle}</p>
              <p className="research-summary">{program.summary}</p>
              <LinkList links={program.links} />
            </header>

            <ul className="research-list" role="list">
              {program.tracks.map((track) => (
                <li key={track.id} className="research-row">
                  <h4>{track.title}</h4>
                  <StatusBadges
                    artifact={track.artifact}
                    artifactNote={track.artifactNote}
                    evidence={track.evidence}
                  />
                  <p className="research-summary">{track.summary}</p>
                  <LinkList links={track.links} />
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <section className="research-section">
        <h2 className="section-heading">Practitioner notes</h2>
        <p className="research-section-intro">{research.notesIntro}</p>
        <ul className="research-list" role="list">
          {research.notes.map((note) => (
            <li key={note.id} className="research-row">
              <h3>{note.title}</h3>
              <StatusBadges artifact={note.artifact} evidence={note.evidence} />
              <p className="research-summary">{note.summary}</p>
              <LinkList links={note.links} />
            </li>
          ))}
        </ul>
      </section>

      <section className="research-section research-methods">
        <h2 className="section-heading">Methods and peer review</h2>

        <div className="research-methods-block">
          <h3>Status labels</h3>
          <div className="research-legend-grid">
            <div>
              <p className="research-legend-title">Artifact</p>
              <dl className="research-legend">
                {research.methods.statusLegend.artifact.map((item) => (
                  <div key={item.label} className="research-legend-row">
                    <dt>{item.label}</dt>
                    <dd>{item.meaning}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div>
              <p className="research-legend-title">Evidence</p>
              <dl className="research-legend">
                {research.methods.statusLegend.evidence.map((item) => (
                  <div key={item.label} className="research-legend-row">
                    <dt>{item.label}</dt>
                    <dd>{item.meaning}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>

        <div className="research-methods-block">
          <h3>How this work is done</h3>
          <ul className="research-plain-list" role="list">
            {research.methods.notes.map((item) => (
              <li key={item.title}>
                <strong>{item.title}:</strong> {item.body}
              </li>
            ))}
          </ul>
        </div>

        <div className="research-methods-block">
          <h3>Related work</h3>
          <ul className="research-plain-list" role="list">
            {research.methods.relatedWork.map((item) => (
              <li key={item.label}>
                <strong>{item.label}</strong> ({item.attribution})
              </li>
            ))}
          </ul>
        </div>

        <div className="research-methods-block">
          <h3>Replication and review</h3>
          <p className="research-summary">
            {research.methods.replication.body}{" "}
            <a href={research.methods.replication.href}>
              {research.methods.replication.linkLabel}
            </a>
            .
          </p>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
