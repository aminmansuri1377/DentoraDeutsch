import localFont from "next/font/local";

/** Display font of the landing (headlines, buttons). */
export const fredoka = localFont({
  src: "./fonts/fredoka.woff2",
  weight: "300 700",
  variable: "--font-fredoka",
  display: "swap",
});

/** Body font of the landing. */
export const nunitoSans = localFont({
  src: "./fonts/nunito-sans.woff2",
  weight: "200 1000",
  variable: "--font-nunito",
  display: "swap",
});

/** Handwritten accent font (speech bubble, quiz guidance). */
export const caveat = localFont({
  src: "./fonts/caveat.woff2",
  weight: "400 700",
  variable: "--font-caveat",
  display: "swap",
});
