# ../requirements/index.md
Feature: Record a demonstration from a script

  @AC1
  Scenario: Replay a search
    Given a search page with a result for "oranges"
    When I record a TypeScript demo that searches for "oranges"
    Then the WebM plays from the search page through the matching result

  @AC2
  Scenario: Follow the interaction
    When I record a move to the field, click, typing "oranges" and pressing Enter
    Then successive frames show pointer travel, a click indicator, partial and complete text and an Enter cue

  @AC3
  Scenario: Demonstrate a live API
    Given an OpenAPI document describing a running fruit API
    When I record an API demo that sends a request through the API view
    Then the video shows the local reference and the response returned by the fruit API

  @AC4
  Scenario: Diagnose incomplete input
    When I run a script with no target
    Then the command exits unsuccessfully and identifies the missing target

  @AC5
  Scenario: Distribute the recorder
    Given a TypeScript demo recorded with the executable Bun script
    When I run the same demo with the compiled binary on Linux x64 without Bun, Node, installed browsers, encoders or package caches
    Then it produces a playable WebM without downloading dependencies

  @AC6
  Scenario: Author a demo using the skill
    Given Claude in WSL has the skill and a description of a running API
    When I ask Claude to create and record an API demo
    Then its OpenAPI document has a descriptive title, operation summary and realistic example
    And its recording shows the demonstrated API response


  @AC7
  Scenario: Reject an unknown command before launching the browser
    Given a TypeScript demo with a target and steps containing an unknown command on line 2
    When I run the demo
    Then the diagnostic identifies line 2 and no video is created

  @AC8
  Scenario: Discover the language offline
    When I run help without a browser or network
    Then I see web and API instructions and skill installation commands

  @AC9
  Scenario: Install the skill safely
    When I preview and install the skill for a selected tool and scope
    Then only the chosen location receives the bundled SKILL.md
    And a second install preserves edits unless I request replacement

  @AC10 @AC11
  Scenario: Author a walkthrough with scoped locators
    When I fill and submit a field inside a form and inspect the result
    Then the demo writes a WebM and distinct viewport, full-page and element PNGs
    And a duplicate screenshot path preserves the first image

  @AC11
  Scenario: Take only a screenshot
    When I disable video and capture a page
    Then the PNG is saved and no WebM is created

  @AC12
  Scenario: Illustrate an API response
    When the callback opens an API operation and sends a request
    Then it can locate and capture the returned value
  @AC14
  Scenario: Build a standalone recorder on each native host
    When I build the CLI and run the same native acceptance tests without downloading browser assets at runtime
    Then web, API and terminal videos, focus and screenshots work on that host

  @AC16
  Scenario: Default video and PNG dimensions
    When a demo runs with the default viewport
    Then the PNG and the WebM track header are 1440 by 1080

  @AC17
  Scenario: Sign in before recording
    Given an interactive user on the local host
    When the user signs in and explicitly resumes
    Then the recorded context has the session and excludes login frames

  @AC19
  Scenario: Publishing requires all installer checks
    Given a release tag with any failed or skipped platform or installer test
    Then the release remains a draft

  @AC20
  Scenario: Discover Spotlight
    When I install the spotlight package and open its help
    Then the executable, entry point, help and bundled skill agree on the name spotlight
    And existing web, API and terminal scripts run unchanged

  @AC21 @AC22
  Scenario: Recognize Spotlight across the CLI and private viewer
    When I use terminal help and open the sign-in viewer
    Then the help has amber and cyan accents and the viewer shows the packaged logo
    And redirected help and version output are plain text

  Scenario: Show a particular result in a recording
    Given a raw HTTP operation with editable path, query and request body
    When I send it and focus an array item by JSON Pointer
    Then the matching row is emphasized beside the request until I clear focus
    And selecting another operation clears the result

  Scenario: Demonstrate a GraphQL query
    When I edit the variables and send the query
    Then the viewer sees the live response from the configured endpoint

  Scenario: Show errors without leaving the configured service
    When the API returns a redirect or HTTP error
    Then the viewer sees the returned status and no redirect is followed
    And a request outside the configured base fails the demo

  @AC27
  Scenario: Record the README quickstart
    Given an empty working directory and the TypeScript example from the README
    When I run spotlight my-demo.ts
    Then my-demo.webm and saved.png are created in that directory

  @AC28
  Scenario: Find contribution and licensing information
    When I follow the license and contributing links in the README
    Then the MIT license matches the package metadata
    And the guide describes how to test the source and the native build

  @AC33 @AC34
  Scenario: Show two actions in a scrolling embedded app
    Given a launcher that opens a sandboxed iframe inside the host page
    When I select a book by role and scroll to the save button by test ID
    Then the app confirms both actions and the host header remains visible
    And the recording shows a click ring at each control
    And only the desktop recording shows a cursor
