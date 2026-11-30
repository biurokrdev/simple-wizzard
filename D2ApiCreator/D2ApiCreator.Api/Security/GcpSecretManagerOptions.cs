namespace D2ApiCreator.Api.Security;

/// <summary>
/// GCP Secret Manager configuration. When enabled, the Entra client secret is
/// fetched at startup from <c>projects/{ProjectId}/secrets/{EntraSecretName}/versions/latest</c>
/// and injected into <c>AzureAd:ClientSecret</c>. Bound from the "GCPSecretManager" section.
/// Disabled by default so local/dev runs without GCP credentials.
/// </summary>
public sealed class GcpSecretManagerOptions
{
    public const string SectionName = "GCPSecretManager";

    public bool Enabled { get; set; }

    public string ProjectId { get; set; } = string.Empty;

    /// <summary>Name of the secret holding the Entra client secret.</summary>
    public string EntraSecretName { get; set; } = string.Empty;
}
