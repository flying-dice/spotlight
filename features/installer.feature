# ../requirements/index.md
Feature: Install Spotlight from a release
  As a demo author I want a verified native executable in my own bin directory.

  @AC18 @AC19
  Scenario Outline: Install a release candidate
    Given the native release asset for my system and its SHA-256 checksum
    When I run <installer> for the candidate version
    Then the installed spotlight prints the candidate version for --version

    Examples:
      | installer                             |
      | install.sh on Linux x64               |
      | install.sh on macOS x64               |
      | install.sh on macOS arm64             |
      | install.ps1 in PowerShell 7           |
      | install.ps1 in Windows PowerShell 5.1 |
      | install.cmd on Windows x64            |

  @AC18 @AC19
  Scenario: Refuse a corrupt executable
    Given a working installation and a damaged copy of the release asset
    When I run the installer with the original checksum
    Then it reports a checksum mismatch and exits unsuccessfully
    And my installed executable remains unchanged
