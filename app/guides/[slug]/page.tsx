import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import Layout from "@/components/layout-client"
import { getGuide, GUIDES } from "@/content/guides"
import { baseOpenGraph, siteUrl } from "@/utils/seo"
import styles from "./guide.module.scss"

interface GuidePageProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({
  params,
}: GuidePageProps): Promise<Metadata> {
  const guide = getGuide((await params).slug)
  if (!guide) return {}

  const url = `${siteUrl}/guides/${guide.slug}`

  return {
    title: guide.title,
    description: guide.description,
    alternates: { canonical: url },
    openGraph: {
      ...baseOpenGraph,
      title: guide.title,
      description: guide.description,
      url,
    },
  }
}

export default async function GuidePage({ params }: GuidePageProps) {
  const guide = getGuide((await params).slug)
  if (!guide) notFound()

  const others = GUIDES.filter((other) => other.slug !== guide.slug)

  return (
    <Layout>
      <main className={styles.page}>
        <article>
          <h1 className={styles.title}>{guide.title}</h1>
          <p className={styles.answer}>{guide.answer}</p>

          {guide.steps.map((step) => (
            <section key={step.heading}>
              <h2 className={styles.heading}>{step.heading}</h2>
              {step.paragraphs.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </section>
          ))}

          <section>
            <h2 className={styles.heading}>How Concertivity helps</h2>
            {guide.product.map((text) => (
              <p key={text}>{text}</p>
            ))}
            <Link href="/register" className={styles.cta}>
              Start free
            </Link>
          </section>
        </article>

        {others.length > 0 && (
          <nav className={styles.more} aria-labelledby="more-guides-heading">
            <h2 id="more-guides-heading" className={styles.heading}>
              More guides
            </h2>
            <ul>
              {others.map((other) => (
                <li key={other.slug}>
                  <Link href={`/guides/${other.slug}`} className={styles.card}>
                    {other.title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </main>
    </Layout>
  )
}
