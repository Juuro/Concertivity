import Link from "next/link"
import { GUIDES } from "@/content/guides"
import styles from "./LandingGuides.module.scss"

export default function LandingGuides() {
  return (
    <section className={styles.guides} aria-labelledby="landing-guides-heading">
      <h2 id="landing-guides-heading" className={styles.heading}>
        Guides
      </h2>
      <ul className={styles.list}>
        {GUIDES.map((guide) => (
          <li key={guide.slug}>
            <Link href={`/guides/${guide.slug}`} className={styles.card}>
              {guide.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
