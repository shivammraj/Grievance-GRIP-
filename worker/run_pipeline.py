"""One-command pipeline runner for GRIP demo data generation, ingestion, classification, clustering, and hypotheses."""

from generate import generate_dataset
from ingest import ingest_csv
from classify import classify_complaints
from cluster import run_clustering
from hypothesize import generate_hypotheses


def main() -> None:
    print("1/5 Generating synthetic complaints...")
    generate_dataset()
    print("2/5 Ingesting & de-identifying...")
    ingest_res = ingest_csv()
    print(f"    Redacted: {ingest_res['redaction_counts']}")
    print("3/5 Classifying & computing embeddings...")
    cls_res = classify_complaints()
    print(f"    Macro F1: {cls_res['value']} ({cls_res['details']['note']})")
    print("4/5 Detecting repeats & clustering...")
    cl_res = run_clustering()
    print(f"    Clusters: {cl_res['cluster_count']}, Validation: {cl_res['validation']}")
    print("5/5 Generating root-cause hypotheses...")
    hyp_res = generate_hypotheses()
    print(f"    Hypotheses: {hyp_res}")


if __name__ == "__main__":
    main()
