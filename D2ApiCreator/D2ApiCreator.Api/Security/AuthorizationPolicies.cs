namespace D2ApiCreator.Api.Security;

/// <summary>
/// Names of the application authorization policies. Backend is the source of truth for
/// access — Angular guards are UX only.
/// </summary>
public static class AuthorizationPolicies
{
    /// <summary>Standard application access (Operator or Administrator). NOTE: this is an API-level
    /// authorization gate; frontend AREA access (which module a user may open) is governed separately
    /// by <see cref="ResourcesProvider"/> — an admin-only user is not shown operator areas, but the admin
    /// module still reads project/version data through these endpoints.</summary>
    public const string RequireAppOperator = "RequireAppOperator";

    /// <summary>Administrative module access (Administrator only).</summary>
    public const string RequireAppAdmin = "RequireAppAdmin";
}
