"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FocusEvent, type MouseEvent } from "react";
import { NAV_ITEMS } from "../content";
import { Wordmark } from "./wordmark";

/** Sticky landing header with scroll state and the compact mobile menu. */
export function LandingHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 960px)");
    const onChange = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onClickOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onClickOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (event.relatedTarget && !headerRef.current?.contains(event.relatedTarget))
      setOpen(false);
  };

  const closeOnAnchor = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    setOpen(false);
    if (!href.startsWith("#")) return;
    const section = document.getElementById(href.slice(1));
    if (!section) return;
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
  };

  return (
    <header
      ref={headerRef}
      className={`site${scrolled ? " scrolled" : ""}`}
      onBlur={onBlur}
    >
      <div className="wrap nav">
        <Wordmark />
        <nav aria-label="Hauptnavigation">
          <ul>
            {NAV_ITEMS.map((item) => (
              <li key={item.href}>
                <a href={item.href}>{item.label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="nav-actions">
          <Link className="login" href="/anmelden">
            Anmelden
          </Link>
          <Link className="btn btn-primary" href="/anmelden">
            Kostenlos starten
          </Link>
          <button
            ref={buttonRef}
            className="menu-btn"
            aria-expanded={open}
            aria-controls="mobile-menu"
            id="menu-btn"
            aria-label={open ? "Menü schließen" : "Menü öffnen"}
            onClick={() => setOpen((value) => !value)}
          >
            <svg className="icon" aria-hidden="true" viewBox="0 0 24 24">
              <path d="M3 7h18" />
              <path d="M3 12h18" />
              <path d="M3 17h18" />
            </svg>
          </button>
        </div>
      </div>
      <nav
        ref={menuRef}
        className={`mobile-menu${open ? " open" : ""}`}
        id="mobile-menu"
        aria-label="Mobile Navigation"
        inert={!open}
      >
        {NAV_ITEMS.map((item) => (
          <a
            key={item.href}
            href={item.href}
            onClick={(event) => closeOnAnchor(event, item.href)}
          >
            {item.label}
          </a>
        ))}
        <Link href="/anmelden" onClick={() => setOpen(false)}>
          Anmelden
        </Link>
        <Link
          href="/anmelden"
          className="btn btn-primary"
          onClick={() => setOpen(false)}
        >
          Kostenlos starten
        </Link>
      </nav>
    </header>
  );
}
