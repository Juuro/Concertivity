import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { isFeatureEnabled, FEATURE_FLAGS } from "../featureFlags"

describe("featureFlags", () => {
  describe("isFeatureEnabled", () => {
    beforeEach(() => {
      // Clear all environment variables before each test
      vi.unstubAllEnvs()
    })

    afterEach(() => {
      vi.unstubAllEnvs()
    })

    it("test_isFeatureEnabled_when_env_var_true_returns_true", () => {
      vi.stubEnv("ENABLE_MUSICBRAINZ", "true")
      expect(isFeatureEnabled(FEATURE_FLAGS.ENABLE_MUSICBRAINZ)).toBe(true)
    })

    it("test_isFeatureEnabled_when_env_var_1_returns_true", () => {
      vi.stubEnv("ENABLE_GEOCODING", "1")
      expect(isFeatureEnabled(FEATURE_FLAGS.ENABLE_GEOCODING)).toBe(true)
    })

    it("test_isFeatureEnabled_when_env_var_yes_returns_true", () => {
      vi.stubEnv("ENABLE_MUSICBRAINZ", "yes")
      expect(isFeatureEnabled(FEATURE_FLAGS.ENABLE_MUSICBRAINZ)).toBe(true)
    })

    it("test_isFeatureEnabled_when_env_var_false_returns_false", () => {
      vi.stubEnv("ENABLE_MUSICBRAINZ", "false")
      expect(isFeatureEnabled(FEATURE_FLAGS.ENABLE_MUSICBRAINZ)).toBe(false)
    })

    it("test_isFeatureEnabled_when_env_var_0_returns_false", () => {
      vi.stubEnv("ENABLE_GEOCODING", "0")
      expect(isFeatureEnabled(FEATURE_FLAGS.ENABLE_GEOCODING)).toBe(false)
    })

    it("test_isFeatureEnabled_when_env_var_undefined_uses_default", () => {
      // No env var set - should use default value
      expect(isFeatureEnabled("NONEXISTENT_FLAG", true)).toBe(true)
      expect(isFeatureEnabled("NONEXISTENT_FLAG", false)).toBe(false)
    })

    it("test_isFeatureEnabled_when_env_var_has_leading_trailing_whitespace_returns_true", () => {
      vi.stubEnv("ENABLE_MUSICBRAINZ", "  true  ")
      expect(isFeatureEnabled(FEATURE_FLAGS.ENABLE_MUSICBRAINZ)).toBe(true)
    })

    it("test_isFeatureEnabled_when_env_var_is_mixed_case_returns_parsed_boolean", () => {
      vi.stubEnv("ENABLE_MUSICBRAINZ", "TRUE")
      expect(isFeatureEnabled(FEATURE_FLAGS.ENABLE_MUSICBRAINZ)).toBe(true)

      vi.stubEnv("ENABLE_GEOCODING", "False")
      expect(isFeatureEnabled(FEATURE_FLAGS.ENABLE_GEOCODING)).toBe(false)
    })

    it("test_isFeatureEnabled_when_map_flag_is_unset_defaults_to_false", () => {
      const originalEnableMapPage = process.env.ENABLE_MAP_PAGE
      delete process.env.ENABLE_MAP_PAGE

      try {
        expect(isFeatureEnabled(FEATURE_FLAGS.ENABLE_MAP_PAGE)).toBe(false)
      } finally {
        if (originalEnableMapPage === undefined) {
          delete process.env.ENABLE_MAP_PAGE
        } else {
          process.env.ENABLE_MAP_PAGE = originalEnableMapPage
        }
      }
    })

    it("test_isFeatureEnabled_when_statistics_widget_flag_is_unset_defaults_to_false", () => {
      const originalEnableStatisticsWidget =
        process.env.ENABLE_STATISTICS_WIDGET
      delete process.env.ENABLE_STATISTICS_WIDGET

      try {
        expect(isFeatureEnabled(FEATURE_FLAGS.ENABLE_STATISTICS_WIDGET)).toBe(
          false
        )
      } finally {
        if (originalEnableStatisticsWidget === undefined) {
          delete process.env.ENABLE_STATISTICS_WIDGET
        } else {
          process.env.ENABLE_STATISTICS_WIDGET = originalEnableStatisticsWidget
        }
      }
    })
  })
})
