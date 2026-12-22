import Link from "next/link";
import { Wordmark } from "./wordmark";

const FOOTER_COLUMNS = [
  {
    title: "PRODUKT",
    links: [
      { href: "#lernpfad", label: "Lernpfad" },
      { href: "#funktionen", label: "Funktionen" },
      { href: "#pro", label: "Pro" },
      { href: "/demo", label: "Demo" },
    ],
  },
  {
    title: "KONTO",
    links: [
      { href: "/anmelden", label: "Anmelden" },
      { href: "/anmelden", label: "Registrieren" },
      { href: "/lernen", label: "Zur App" },
    ],
  },
  {
    title: "HILFE",
    links: [
      { href: "/hilfe", label: "Hilfe & Support" },
      { href: "/datenschutz", label: "Datenschutz" },
    ],
  },
] as const;

export function LandingFooter() {
  return (
    <footer>
      <div className="wrap">
        <div className="foot">
          <div>
            <Wordmark />
            <p>Dein Lernraum für Zahnmedizin. Jeden Tag ein Stück besser.</p>
          </div>
          {FOOTER_COLUMNS.map((column) => (
            <div key={column.title}>
              <h4>{column.title}</h4>
              <ul>
                {column.links.map((link) => (
                  <li key={link.label}>
                    {link.href.startsWith("#") ? (
                      <a href={link.href}>{link.label}</a>
                    ) : (
                      <Link href={link.href}>{link.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="legal">
          <span>© 2026 Zahn Uni</span>
          <span>Gemacht für Studierende der Zahnmedizin</span>
        </div>
      </div>
    </footer>
  );
}
