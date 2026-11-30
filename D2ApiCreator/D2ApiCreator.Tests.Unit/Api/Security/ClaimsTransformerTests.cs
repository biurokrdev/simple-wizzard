using System.Security.Claims;
using D2ApiCreator.Api.Security;
using FluentAssertions;
using Microsoft.Extensions.Options;

namespace D2ApiCreator.Tests.Unit.Api.Security;

/// <summary>
/// Group→role mapping: the transformer turns Entra "groups" claims into
/// application role claims used by the authorization policies.
/// </summary>
public class ClaimsTransformerTests
{
    private static ClaimsTransformer BuildTransformer() =>
        new(Options.Create(new RolesOptions
        {
            GroupPrefix = "APP_GRP_",
            Roles = new List<RoleGroupMapping>
            {
                new() { RoleName = "Operator", GroupNames = new() { "APP_GRP_Pracownik" } },
                new() { RoleName = "Administrator", GroupNames = new() { "APP_GRP_Administrator" } },
            }
        }));

    private static ClaimsPrincipal PrincipalWithGroups(params string[] groups)
    {
        var claims = groups.Select(g => new Claim("groups", g)).ToList();
        var identity = new ClaimsIdentity(claims, authenticationType: "TestAuth", nameType: "name", roleType: "roles");
        return new ClaimsPrincipal(identity);
    }

    [Fact]
    public async Task Maps_admin_group_to_admin_role()
    {
        var principal = PrincipalWithGroups("APP_GRP_Administrator");

        var result = await BuildTransformer().TransformAsync(principal);

        result.IsInRole("Administrator").Should().BeTrue();
        result.IsInRole("Operator").Should().BeFalse();
    }

    [Fact]
    public async Task Maps_operator_group_case_insensitively()
    {
        var principal = PrincipalWithGroups("app_grp_pracownik");

        var result = await BuildTransformer().TransformAsync(principal);

        result.IsInRole("Operator").Should().BeTrue();
    }

    [Fact]
    public async Task Maps_group_identifier_carried_under_role_claim_type()
    {
        // Some federations emit the group/role identifier under the WS-Fed role URI rather than "groups".
        var identity = new ClaimsIdentity(
            new[] { new Claim(ClaimTypes.Role, "APP_GRP_Administrator") },
            "TestAuth", "name", "roles");
        var principal = new ClaimsPrincipal(identity);

        var result = await BuildTransformer().TransformAsync(principal);

        result.IsInRole("Administrator").Should().BeTrue();
    }

    [Fact]
    public async Task No_matching_group_grants_no_role()
    {
        var principal = PrincipalWithGroups("APP_GRP_SomethingElse");

        var result = await BuildTransformer().TransformAsync(principal);

        result.IsInRole("Administrator").Should().BeFalse();
        result.IsInRole("Operator").Should().BeFalse();
    }

    [Fact]
    public async Task Is_idempotent_when_run_twice()
    {
        var transformer = BuildTransformer();
        var principal = PrincipalWithGroups("APP_GRP_Administrator");

        var once = await transformer.TransformAsync(principal);
        var twice = await transformer.TransformAsync(once);

        twice.FindAll("roles").Count(c => c.Value == "Administrator").Should().Be(1);
    }

    [Fact]
    public async Task Unauthenticated_principal_is_left_untouched()
    {
        var anonymous = new ClaimsPrincipal(new ClaimsIdentity()); // not authenticated

        var result = await BuildTransformer().TransformAsync(anonymous);

        result.FindAll("roles").Should().BeEmpty();
    }

    [Fact]
    public async Task Preserves_native_app_role_claims()
    {
        // App Roles and group mapping coexist: a token-issued "roles" claim survives.
        var identity = new ClaimsIdentity(
            new[] { new Claim("roles", "Administrator"), new Claim("groups", "APP_GRP_Pracownik") },
            "TestAuth", "name", "roles");
        var principal = new ClaimsPrincipal(identity);

        var result = await BuildTransformer().TransformAsync(principal);

        result.IsInRole("Administrator").Should().BeTrue();      // native app role preserved
        result.IsInRole("Operator").Should().BeTrue();  // added from group mapping
    }
}
