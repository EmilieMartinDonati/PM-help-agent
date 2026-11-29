import { describe, expect, it } from "vitest";
import { buildProductDigest, waitingForProduct } from "@/app/evolutions/_lib/product-digest-message";

const backlog = { evolutionsToReview: 7, riceToReview: 2, storiesToValidate: 3, pendingRequests: 25 };

describe("evening digest for #product", () => {
  it("counts what waits for the product owner, not the agent's own backlog", () => {
    expect(waitingForProduct(backlog)).toBe(12);
  });

  it("lists each kind with a link to the app, and says the threshold", () => {
    const message = buildProductDigest(backlog, { threshold: 10, appUrl: "https://app.example.com/" });
    expect(message.text).toBe("📋 12 éléments attendent le produit");
    const body = JSON.stringify(message.blocks);
    expect(body).toContain("<https://app.example.com/evolutions|7 évolutions à étudier>");
    expect(body).toContain("<https://app.example.com/user-stories|3 user stories à valider>");
    expect(body).toContain("au-delà de 10 éléments");
    expect(body).toContain("25 demandes clients en attente d'analyse");
    // A kind with nothing waiting is left out.
    expect(JSON.stringify(buildProductDigest({ ...backlog, riceToReview: 0 }, { threshold: 10 }).blocks)).not.toContain("RICE");
  });
});
