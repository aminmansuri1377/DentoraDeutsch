import Image from "next/image";

/** Closing call to action with the Zahn Uni mascot. */
export function FinalCta() {
  return (
    <section className="block" style={{ paddingTop: 20 }}>
      <div className="wrap">
        <div className="final rv">
          <div>
            <h2>Dein nächster Aha-Moment wartet.</h2>
            <p>
              Lerne Zahnmedizin in kleinen Schritten. Starte mit deiner
              E-Mail-Adresse – in weniger als einer Minute bist du in deiner
              ersten Lektion.
            </p>
            <div className="hero-ctas">
              <a href="/anmelden" className="btn btn-primary">
                Jetzt loslegen
              </a>
              <a href="/demo" className="btn btn-ghost">
                Demo ansehen
              </a>
            </div>
          </div>
          <Image
            src="/landing/img/zahn-uni-rabbit-and-tooth.webp"
            width={740}
            height={455}
            sizes="(max-width: 960px) 90vw, 560px"
            loading="lazy"
            alt="Zahn Uni Maskottchen: ein lila Hase mit Brille neben einem lächelnden Zahn"
          />
        </div>
      </div>
    </section>
  );
}
