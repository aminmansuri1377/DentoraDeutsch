/** Shared SVG symbols used through `<use href="#…" />` on the landing. */
export function LandingSprite() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="0"
      height="0"
      style={{ position: "absolute" }}
      aria-hidden="true"
    >
      <symbol id="brand" viewBox="0 0 46 48">
        <path
          fill="currentColor"
          d="M21 6C10 1 2 7 2 18c0 7 4 11 6 19 1 4 3 7 6 7 6 0 4-14 9-14s3 14 9 14c3 0 5-4 6-8 2-7 5-12 5-18C43 7 35 2 27 5c-2 1-4 2-6 1Z"
        />
        <path
          d="M14 18q8 12 17 0"
          fill="none"
          stroke="white"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M37 0q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9"
          fill="#76e1bd"
          stroke="white"
          strokeWidth="1.5"
        />
      </symbol>
      <symbol id="arrow" viewBox="0 0 24 24">
        <path d="M4 12h16m-7-7 7 7-7 7" />
      </symbol>
      <symbol id="tooth" viewBox="0 0 24 24">
        <path d="M12 4C8 1 3 3 3 8c0 3 2 6 3 10 1 5 3 5 4 0 1-5 3-5 4 0 1 5 3 5 4 0 1-4 3-7 3-10 0-5-5-7-9-4Zm0 0 2 1" />
      </symbol>
      <symbol id="sparkle" viewBox="0 0 32 32">
        <path d="M16 0Q18 14 32 16 18 18 16 32 14 18 0 16 14 14 16 0" />
      </symbol>
      <symbol id="fire" viewBox="0 0 32 36">
        <path
          fill="#ff8528"
          d="M14 1c8 3 13 12 12 17 2-1 3-3 3-5 8 16-7 25-17 22C3 33-2 23 4 14c0 4 2 5 3 5C6 12 16 8 14 1Z"
        />
        <path
          fill="#ffd34d"
          d="M16 15c2 6-7 7-7 13a8 8 0 0 0 16-1c0-4-4-10-9-12"
        />
      </symbol>
    </svg>
  );
}
