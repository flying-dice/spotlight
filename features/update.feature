# Story: requirements/index.md AC18
Feature: Update the installed recorder
  As a standalone user
  I want to upgrade from a verified release without losing a working recorder

  @AC18
  Scenario: Check for a stable release
    When I run demoscript self-update --check
    Then I see my installed version and the latest stable release version
    And the installed executable stays unchanged

  @AC18 @AC19
  Scenario: Reinstall the verified native release
    Given a standalone recorder and a release directory with its native executable and SHA-256 file
    When I run demoscript self-update --from-dir with that directory and --reinstall
    Then the installed executable is replaced
    And demoscript --version still reports the release version

  @AC18 @AC19
  Scenario: Reject a corrupt release
    Given a standalone recorder and a release directory with an incorrect SHA-256 file
    When I try to reinstall the release
    Then the command fails with a checksum diagnostic
    And the original recorder still reports its version

  @AC18
  Scenario: Preserve a newer installation
    Given the installed version is newer than the available stable release
    When I run demoscript self-update
    Then the command refuses to downgrade and leaves the recorder unchanged
