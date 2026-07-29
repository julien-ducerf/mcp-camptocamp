import { describe, expect, it } from "vitest";
import {
  normalizeActivities,
  normalizeOrientations,
  validateGlobalRating,
  validateRockFreeRating,
} from "../../src/converters/routes.js";

describe("route search converters", () => {
  it("normalizes French and English activity aliases", () => {
    expect(
      normalizeActivities([
        "escalade",
        "climbing",
        "alpinisme",
        "ski de randonnée",
      ])
    ).toEqual([
      "rock_climbing",
      "mountain_climbing",
      "skitouring",
    ]);
  });

  it("keeps official Camptocamp activity identifiers", () => {
    expect(
      normalizeActivities([
        "rock_climbing",
        "mountain_climbing",
      ])
    ).toEqual([
      "rock_climbing",
      "mountain_climbing",
    ]);
  });

  it("rejects unsupported activities", () => {
    expect(() =>
      normalizeActivities(["natation synchronisée"])
    ).toThrow('Unsupported activity "natation synchronisée"');
  });

  it("normalizes French and English orientations", () => {
    expect(
      normalizeOrientations([
        "sud-est",
        "North",
        "ouest",
        "SW",
      ])
    ).toEqual([
      "SE",
      "N",
      "W",
      "SW",
    ]);
  });

  it("rejects unsupported orientations", () => {
    expect(() =>
      normalizeOrientations(["verticale"])
    ).toThrow('Unsupported orientation "verticale"');
  });

  it("normalizes valid alpine global ratings", () => {
    expect(
      validateGlobalRating("d+", "global_rating_max")
    ).toBe("D+");

    expect(
      validateGlobalRating(" ad ", "global_rating_min")
    ).toBe("AD");
  });

  it("detects a climbing grade used as a global rating", () => {
    expect(() =>
      validateGlobalRating("5c", "global_rating_max")
    ).toThrow(
      "Use rock_free_rating_min or rock_free_rating_max instead."
    );
  });

  it("normalizes valid free-climbing grades", () => {
    expect(
      validateRockFreeRating(
        " 6A+ ",
        "rock_free_rating_max"
      )
    ).toBe("6a+");
  });

  it("detects an alpine rating used as a free-climbing grade", () => {
    expect(() =>
      validateRockFreeRating(
        "D+",
        "rock_free_rating_max"
      )
    ).toThrow(
      "Use global_rating_min or global_rating_max instead."
    );
  });
});
