"""Foundry pipeline: raw crisis_hrp_funding -> ontology backing datasets.

Drop this file into a Code Repository (Pipelines > Python transforms) on the
enrollment after uploading databricks/data/crisis_hrp_funding.csv as the raw
dataset. It produces the same three datasets as the local generator
(foundry/datasets/build_ontology_datasets.py), so either path works — the
in-platform pipeline is the one to show, since it gives Foundry full data
lineage from raw CSV to ontology object.

Adjust the dataset paths to your project's namespace.
"""

from pyspark.sql import Window
from pyspark.sql import functions as F
from transforms.api import Input, Output, transform_df

RAW = "/CrisisTopography/raw/crisis_hrp_funding"
NS = "/CrisisTopography/ontology"


@transform_df(
    Output(f"{NS}/crisis_snapshots"),
    raw=Input(RAW),
)
def crisis_snapshots(raw):
    """One row per (crisis_id, year): the latest monthly snapshot, with
    funding/requirements summed over the plan allocations covering it."""
    latest = Window.partitionBy("crisis_id", "crisis_year")
    snap = (
        raw.withColumn("max_month", F.max("crisis_month").over(latest))
           .filter(F.col("crisis_month") == F.col("max_month"))
    )
    return (
        snap.groupBy("crisis_id", "crisis_year")
        .agg(
            F.first("crisis_name").alias("crisis_name"),
            F.first("iso3").alias("iso3"),
            F.first("country").alias("country"),
            F.first("crisis_month").alias("snapshot_month"),
            F.first("inform_severity_index").alias("severity"),
            F.first("total_affected").alias("total_affected"),
            F.coalesce(F.sum("funding"), F.lit(0.0)).alias("funding_usd"),
            F.coalesce(F.sum("requirements"), F.lit(0.0)).alias("requirements_usd"),
            F.first("overlooked_crisis").alias("overlooked"),
        )
        .withColumnRenamed("crisis_year", "year")
        .withColumn("crisis_key", F.concat_ws("-", "crisis_id", "year"))
        .withColumn(
            "coverage",
            F.when(
                F.col("requirements_usd") > 0,
                F.least(F.col("funding_usd") / F.col("requirements_usd"), F.lit(1.0)),
            ).otherwise(F.lit(0.0)),
        )
    )


@transform_df(
    Output(f"{NS}/plan_allocations"),
    raw=Input(RAW),
)
def plan_allocations(raw):
    """One row per (hrp_code, iso3, year): the country slice of an HRP —
    the unit at which funding can actually be reallocated."""
    covered = raw.filter(F.col("has_hrp") & F.col("hrp_code").isNotNull())
    return (
        covered.groupBy("hrp_code", "iso3", "hrp_year")
        .agg(
            F.first("hrp_name").alias("hrp_name"),
            F.first("hrp_type_name").alias("hrp_type"),
            F.first("country").alias("country"),
            F.first("requirements").alias("requirements_usd"),
            F.first("funding").alias("funding_usd"),
            F.first("percent_funding").alias("percent_funding"),
        )
        .withColumnRenamed("hrp_year", "year")
        .withColumn("plan_key", F.concat_ws("-", "hrp_code", "iso3", "year"))
    )


@transform_df(
    Output(f"{NS}/crisis_plan_links"),
    raw=Input(RAW),
)
def crisis_plan_links(raw):
    """Many-to-many link table backing crisis-covered-by-plan."""
    latest = Window.partitionBy("crisis_id", "crisis_year")
    covered = (
        raw.filter(F.col("has_hrp") & F.col("hrp_code").isNotNull())
           .withColumn("max_month", F.max("crisis_month").over(latest))
           .filter(F.col("crisis_month") == F.col("max_month"))
    )
    return (
        covered.select(
            F.concat_ws("-", "hrp_code", "iso3", "crisis_year").alias("plan_key"),
            F.concat_ws("-", "crisis_id", "crisis_year").alias("crisis_key"),
        )
        .distinct()
        .withColumn("link_key", F.concat_ws("|", "plan_key", "crisis_key"))
    )
