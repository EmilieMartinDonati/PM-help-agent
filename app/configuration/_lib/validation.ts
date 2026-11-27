import type { FormikErrors } from "formik";
import type { ConfigurationFormValues, Feature, Module } from "./types";
import { MAX_CRITICITY, MIN_CRITICITY } from "./types";

type Item = Pick<Module | Feature, "name" | "criticity" | "lastUpdateDate">;

function validateItem(item: Item): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!item.name.trim()) errors.name = "Le nom est obligatoire.";
  const criticity = Number(item.criticity);
  if (!Number.isInteger(criticity) || criticity < MIN_CRITICITY || criticity > MAX_CRITICITY) {
    errors.criticity = `Entre ${MIN_CRITICITY} et ${MAX_CRITICITY}.`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(item.lastUpdateDate)) errors.lastUpdateDate = "Date obligatoire.";
  return errors;
}

export function validateConfiguration(values: ConfigurationFormValues): FormikErrors<ConfigurationFormValues> {
  let hasErrors = false;

  const modules = values.modules.map((module) => {
    const moduleErrors: Record<string, unknown> = validateItem(module);
    const features = module.features.map((feature) => {
      const featureErrors = validateItem(feature);
      return Object.keys(featureErrors).length ? featureErrors : undefined;
    });
    if (features.some(Boolean)) moduleErrors.features = features;
    if (Object.keys(moduleErrors).length) {
      hasErrors = true;
      return moduleErrors;
    }
    return undefined;
  });

  return hasErrors ? ({ modules } as FormikErrors<ConfigurationFormValues>) : {};
}
