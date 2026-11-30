using System.Net;
using System.Net.Http.Json;
using D2ApiCreator.Tests.Integration.Common;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace D2ApiCreator.Tests.Integration;

/// <summary>
/// End-to-end authorization checks for representative endpoints. These exercise the real middleware
/// pipeline and the real RequireAppOperator / RequireAppAdmin policies, so they fail if a policy is
/// ever dropped from a controller. A user must hold an application role (Operator or Administrator)
/// — mere authentication is not enough.
/// </summary>
public class AuthorizationTests : IClassFixture<AuthTestWebApplicationFactory>
{
    private readonly AuthTestWebApplicationFactory _factory;

    // A representative operator endpoint whose handler is pure (no DB/GCS) so a 200 proves the
    // authorization pipeline let the request through — nothing else can fail.
    private const string OperatorEndpoint = "/api/v1/examples?name=test";

    private const string ProjectsEndpoint = "/api/v1/projects";

    // An admin-only endpoint (RequireAppAdmin) used to prove Operator is NOT elevated to admin.
    private const string AdminEndpoint = "/api/v1/admin/tenants";

    private const string ResourcesEndpoint = "/api/v1/identity/resources";

    public AuthorizationTests(AuthTestWebApplicationFactory factory) => _factory = factory;

    private HttpClient CreateClient(string? roles) => _factory.CreateClientWithRoles(roles);

    private static StringContent EmptyJson() =>
        new("{}", System.Text.Encoding.UTF8, "application/json");

    // ── Host configuration ──────────────────────────────────────────────────

    [Fact]
    public void Host_RunsWithRealPolicies_NotDevBypass()
    {
        // UseSetting must win over appsettings*.json (including a local appsettings.Development.json
        // that may enable Auth:DevBypass), otherwise these tests would run against open policies.
        var configuration = _factory.Services.GetRequiredService<IConfiguration>();

        configuration.GetValue<bool>("Auth:DevBypass").Should().BeFalse();
        configuration["AzureAd:TenantId"].Should().NotBe("<TENANT_ID>");
        configuration["AzureAd:ClientId"].Should().NotBe("<CLIENT_ID>");
    }

    // ── Anonymous endpoints ─────────────────────────────────────────────────

    [Theory]
    [InlineData("/api/v1/health")]
    [InlineData("/health")]
    public async Task Health_WithoutToken_Returns200(string url)
    {
        var response = await CreateClient(roles: null).GetAsync(url);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    // ── Operator endpoints (RequireAppOperator) ─────────────────────────────

    [Theory]
    [InlineData(OperatorEndpoint)]
    [InlineData(ProjectsEndpoint)]
    [InlineData("/api/v1/tenants?corporateKey=X")]
    [InlineData("/api/v1/dictionaries/statuses")]
    [InlineData("/api/v1/workerprofiles/visible")]
    [InlineData(ResourcesEndpoint)]
    public async Task OperatorEndpoint_WithoutToken_Returns401(string url)
    {
        var response = await CreateClient(roles: null).GetAsync(url);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Theory]
    [InlineData(OperatorEndpoint)]
    [InlineData(ProjectsEndpoint)]
    [InlineData("/api/v1/tenants?corporateKey=X")]
    [InlineData("/api/v1/dictionaries/statuses")]
    [InlineData("/api/v1/workerprofiles/visible")]
    [InlineData(ResourcesEndpoint)]
    public async Task OperatorEndpoint_AuthenticatedButNoRole_Returns403(string url)
    {
        var response = await CreateClient(roles: "").GetAsync(url);

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task OperatorEndpoint_WithUnrelatedRole_Returns403()
    {
        var response = await CreateClient(roles: "SomeOtherRole").GetAsync(OperatorEndpoint);

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task OperatorEndpoint_WithOperatorRole_Returns200()
    {
        var response = await CreateClient(roles: "Operator").GetAsync(OperatorEndpoint);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task OperatorEndpoint_WithAdministratorRole_Returns200()
    {
        // API-level access: RequireAppOperator admits Administrator too. Frontend AREA access (which
        // module the user may open) is governed separately by ResourcesProvider.
        var response = await CreateClient(roles: "Administrator").GetAsync(OperatorEndpoint);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData("Operator")]
    [InlineData("Administrator")]
    public async Task Projects_WithApplicationRole_IsNotBlockedByAuthorization(string role)
    {
        // The handler needs the database, which this hermetic host does not have — any status other
        // than 401/403 proves the RequireAppOperator policy let the request through.
        var response = await CreateClient(roles: role).GetAsync(ProjectsEndpoint);

        response.StatusCode.Should().NotBe(HttpStatusCode.Unauthorized);
        response.StatusCode.Should().NotBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Dictionary_WithOperatorRole_Returns200()
    {
        var response = await CreateClient(roles: "Operator").GetAsync("/api/v1/dictionaries/statuses");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task ProjectsCreate_WithoutToken_Returns401()
    {
        var response = await CreateClient(roles: null).PostAsync(ProjectsEndpoint, EmptyJson());

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task ProjectsCreate_AuthenticatedButNoRole_Returns403()
    {
        var response = await CreateClient(roles: "").PostAsync(ProjectsEndpoint, EmptyJson());

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    // ── Admin endpoints (RequireAppAdmin) ───────────────────────────────────

    [Theory]
    [InlineData(AdminEndpoint)]
    [InlineData("/api/v1/approvals/pending")]
    [InlineData("/api/v1/workerprofiles")]
    [InlineData("/api/v1/identity/users?query=john")]
    public async Task AdminEndpoint_WithoutToken_Returns401(string url)
    {
        var response = await CreateClient(roles: null).GetAsync(url);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Theory]
    [InlineData(AdminEndpoint)]
    [InlineData("/api/v1/approvals/pending")]
    [InlineData("/api/v1/workerprofiles")]
    [InlineData("/api/v1/identity/users?query=john")]
    public async Task AdminEndpoint_WithOperatorRole_Returns403(string url)
    {
        // Operator must NOT reach admin endpoints, proving they stay stricter than RequireAppOperator.
        var response = await CreateClient(roles: "Operator").GetAsync(url);

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task AdminTenants_WithAdministratorRole_IsNotBlockedByAuthorization()
    {
        // DB-backed handler (no database in this host) — anything but 401/403 proves the
        // RequireAppAdmin policy passed.
        var response = await CreateClient(roles: "Administrator").GetAsync(AdminEndpoint);

        response.StatusCode.Should().NotBe(HttpStatusCode.Unauthorized);
        response.StatusCode.Should().NotBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task IdentityUsers_WithAdministratorRole_AndEmptyQuery_Returns400()
    {
        var response = await CreateClient(roles: "Administrator").GetAsync("/api/v1/identity/users?query=");

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Theory]
    [InlineData("approve")]
    [InlineData("reject")]
    public async Task ApprovalDecision_WithOperatorRole_Returns403(string decision)
    {
        var response = await CreateClient(roles: "Operator")
            .PostAsync($"/api/v1/approvals/{Guid.NewGuid()}/{decision}", EmptyJson());

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task ApprovalNotes_WithOperatorRole_Returns403()
    {
        var response = await CreateClient(roles: "Operator")
            .PutAsync($"/api/v1/approvals/{Guid.NewGuid()}/notes", EmptyJson());

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task ApprovalSubmit_WithOperatorRole_IsNotBlockedByAuthorization()
    {
        // submit is the one Approvals action open to Operator; the version does not exist, so the
        // handler answers with a non-auth status — anything but 401/403 proves the policy passed.
        var response = await CreateClient(roles: "Operator")
            .PostAsync($"/api/v1/approvals/{Guid.NewGuid()}/submit", EmptyJson());

        response.StatusCode.Should().NotBe(HttpStatusCode.Unauthorized);
        response.StatusCode.Should().NotBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task ApprovalSubmit_AuthenticatedButNoRole_Returns403()
    {
        var response = await CreateClient(roles: "")
            .PostAsync($"/api/v1/approvals/{Guid.NewGuid()}/submit", EmptyJson());

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task WorkerProfileDelete_WithOperatorRole_Returns403()
    {
        var response = await CreateClient(roles: "Operator")
            .DeleteAsync($"/api/v1/workerprofiles/{Guid.NewGuid()}");

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task DictionariesCacheRefresh_WithOperatorRole_Returns403()
    {
        var response = await CreateClient(roles: "Operator")
            .PutAsync("/api/v1/dictionaries/cache", EmptyJson());

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task DictionariesCacheRefresh_WithoutToken_Returns401()
    {
        var response = await CreateClient(roles: null)
            .PutAsync("/api/v1/dictionaries/cache", EmptyJson());

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task IdentityUsers_WithAdministratorRole_Returns404_WhenGraphNotConfigured()
    {
        // No client secret in the test host → DisabledGraphUserService → lookup yields 404.
        var response = await CreateClient(roles: "Administrator")
            .GetAsync("/api/v1/identity/users?query=john");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    // ── Resource matrix (GET identity/resources) ────────────────────────────

    [Fact]
    public async Task Resources_Operator_GetsProjectsAndTeamsOnly()
    {
        var resources = await CreateClient(roles: "Operator").GetFromJsonAsync<string[]>(ResourcesEndpoint);

        resources.Should().BeEquivalentTo("projects", "teams");
    }

    [Fact]
    public async Task Resources_Administrator_GetsAdminOnly()
    {
        var resources = await CreateClient(roles: "Administrator").GetFromJsonAsync<string[]>(ResourcesEndpoint);

        resources.Should().BeEquivalentTo("admin");
    }

    [Fact]
    public async Task Resources_BothRoles_GetsUnion()
    {
        var resources = await CreateClient(roles: "Operator,Administrator")
            .GetFromJsonAsync<string[]>(ResourcesEndpoint);

        resources.Should().Equal("projects", "teams", "admin");
    }
}
