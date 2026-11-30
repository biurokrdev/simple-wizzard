using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace D2ApiCreator.Tests.Integration.Common;

/// <summary>
/// Boots the real API pipeline (real controllers, real <c>[Authorize]</c> attributes and real
/// RequireAppOperator / RequireAppAdmin policies) but swaps Entra JWT bearer for
/// <see cref="TestAuthHandler"/> as the default scheme, so access control can be driven per-request
/// via headers. The host is a hermetic slice: no database, no GCS, and Entra is wired for real
/// (NOT dev-bypass) so the genuine role policies are exercised.
/// </summary>
public sealed class AuthTestWebApplicationFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");

        builder.UseTestAuthentication();

        // No DB / GCS in this slice.
        builder.UseSetting("ConnectionStrings:DefaultConnection", "");
        builder.UseSetting("GoogleCloudStorage:BucketName", "");

        // Handlers that depend on the database / file storage are never constructed with a working
        // backend here — authorization short-circuits protected requests and the 200-path endpoints
        // used by the tests have no such dependencies — so skip the eager build-time DI validation.
        builder.UseDefaultServiceProvider(options => options.ValidateOnBuild = false);
    }
}

/// <summary>Shared test-auth wiring for the integration test hosts.</summary>
public static class TestAuthenticationExtensions
{
    /// <summary>
    /// Forces the real Entra wiring (never the dev bypass) with dummy identifiers and makes
    /// <see cref="TestAuthHandler"/> the default scheme.
    /// </summary>
    public static IWebHostBuilder UseTestAuthentication(this IWebHostBuilder builder)
    {
        // Minimal-hosting gotcha: the factory's ConfigureAppConfiguration runs AFTER Program.cs has
        // already read builder.Configuration (in AddInfrastructure / AddEntraIdAuthentication). Host
        // settings applied via UseSetting are visible early, so we use those instead.
        //
        // Real Entra wiring (genuine RequireRole policies), never the dev bypass; deterministic role
        // names; dummy ClientId/TenantId so Microsoft.Identity.Web option validation passes (the real
        // schemes are never invoked — TestAuthHandler handles auth).
        builder.UseSetting("Auth:DevBypass", "false");
        builder.UseSetting("AzureAd:OperatorRole", "Operator");
        builder.UseSetting("AzureAd:AdminRole", "Administrator");
        builder.UseSetting("AzureAd:ClientId", "5b0f6c1e-3d47-4a92-8e15-c7a9d2f4b681");
        builder.UseSetting("AzureAd:TenantId", "9e2a7d34-61bc-4f08-a5d3-0c8e4b17f926");

        builder.ConfigureTestServices(services =>
        {
            services.AddAuthentication()
                .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });

            // Point every default scheme at the test handler so [Authorize] authenticates through it
            // and the real Entra schemes are never materialized.
            services.Configure<AuthenticationOptions>(options =>
            {
                options.DefaultScheme = TestAuthHandler.SchemeName;
                options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
            });
        });

        return builder;
    }

    /// <summary>
    /// Client for the given access path: <c>null</c> → anonymous (no test headers → 401 on protected
    /// endpoints); empty string → authenticated without any role; otherwise a comma-separated role list.
    /// </summary>
    public static HttpClient CreateClientWithRoles(this WebApplicationFactory<Program> factory, string? roles)
    {
        var client = factory.CreateClient();
        if (roles is not null)
        {
            client.DefaultRequestHeaders.Add(TestAuthHandler.AuthHeader, "true");
            if (roles.Length > 0)
                client.DefaultRequestHeaders.Add(TestAuthHandler.RolesHeader, roles);
        }
        return client;
    }
}
