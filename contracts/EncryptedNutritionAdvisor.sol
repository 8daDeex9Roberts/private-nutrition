// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract EncryptedNutritionAdvisor is SepoliaConfig {
    struct EncryptedDiary {
        uint256 id;
        euint32 encryptedMeal;    // Encrypted meal entry
        euint32 encryptedCalories; // Encrypted calories
        euint32 encryptedGoal;    // Encrypted health goal
        uint256 timestamp;
    }

    struct DecryptedAdvice {
        string meal;
        string calories;
        string recommendation;
        bool isRevealed;
    }

    uint256 public diaryCount;
    mapping(uint256 => EncryptedDiary) public encryptedDiaries;
    mapping(uint256 => DecryptedAdvice) public decryptedAdvices;

    mapping(string => euint32) private encryptedRecommendationCount;
    string[] private recommendationList;

    mapping(uint256 => uint256) private requestToDiaryId;

    event DiarySubmitted(uint256 indexed id, uint256 timestamp);
    event DecryptionRequested(uint256 indexed id);
    event AdviceDecrypted(uint256 indexed id);

    modifier onlyUser(uint256 diaryId) {
        _; // Access control placeholder
    }

    /// @notice Submit an encrypted meal diary
    function submitEncryptedDiary(
        euint32 encryptedMeal,
        euint32 encryptedCalories,
        euint32 encryptedGoal
    ) public {
        diaryCount += 1;
        uint256 newId = diaryCount;

        encryptedDiaries[newId] = EncryptedDiary({
            id: newId,
            encryptedMeal: encryptedMeal,
            encryptedCalories: encryptedCalories,
            encryptedGoal: encryptedGoal,
            timestamp: block.timestamp
        });

        decryptedAdvices[newId] = DecryptedAdvice({
            meal: "",
            calories: "",
            recommendation: "",
            isRevealed: false
        });

        emit DiarySubmitted(newId, block.timestamp);
    }

    /// @notice Request decryption for personalized advice
    function requestDiaryDecryption(uint256 diaryId) public onlyUser(diaryId) {
        EncryptedDiary storage diary = encryptedDiaries[diaryId];
        require(!decryptedAdvices[diaryId].isRevealed, "Already decrypted");

        bytes32 ;
        ciphertexts[0] = FHE.toBytes32(diary.encryptedMeal);
        ciphertexts[1] = FHE.toBytes32(diary.encryptedCalories);
        ciphertexts[2] = FHE.toBytes32(diary.encryptedGoal);

        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptDiary.selector);
        requestToDiaryId[reqId] = diaryId;

        emit DecryptionRequested(diaryId);
    }

    /// @notice Callback with decrypted advice
    function decryptDiary(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 diaryId = requestToDiaryId[requestId];
        require(diaryId != 0, "Invalid request");

        EncryptedDiary storage eDiary = encryptedDiaries[diaryId];
        DecryptedAdvice storage dAdvice = decryptedAdvices[diaryId];
        require(!dAdvice.isRevealed, "Already decrypted");

        FHE.checkSignatures(requestId, cleartexts, proof);

        string[] memory results = abi.decode(cleartexts, (string[]));

        dAdvice.meal = results[0];
        dAdvice.calories = results[1];
        dAdvice.recommendation = results[2];
        dAdvice.isRevealed = true;

        if (FHE.isInitialized(encryptedRecommendationCount[dAdvice.recommendation]) == false) {
            encryptedRecommendationCount[dAdvice.recommendation] = FHE.asEuint32(0);
            recommendationList.push(dAdvice.recommendation);
        }
        encryptedRecommendationCount[dAdvice.recommendation] = FHE.add(
            encryptedRecommendationCount[dAdvice.recommendation],
            FHE.asEuint32(1)
        );

        emit AdviceDecrypted(diaryId);
    }

    /// @notice Retrieve decrypted advice
    function getDecryptedAdvice(uint256 diaryId) public view returns (
        string memory meal,
        string memory calories,
        string memory recommendation,
        bool isRevealed
    ) {
        DecryptedAdvice storage a = decryptedAdvices[diaryId];
        return (a.meal, a.calories, a.recommendation, a.isRevealed);
    }

    /// @notice Get encrypted recommendation count
    function getEncryptedRecommendationCount(string memory recommendation) public view returns (euint32) {
        return encryptedRecommendationCount[recommendation];
    }

    /// @notice Request decryption of recommendation count
    function requestRecommendationCountDecryption(string memory recommendation) public {
        euint32 count = encryptedRecommendationCount[recommendation];
        require(FHE.isInitialized(count), "Recommendation not found");

        bytes32 ;
        ciphertexts[0] = FHE.toBytes32(count);

        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptRecommendationCount.selector);
        requestToDiaryId[reqId] = bytes32ToUint(keccak256(abi.encodePacked(recommendation)));
    }

    /// @notice Callback for decrypted recommendation count
    function decryptRecommendationCount(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 recommendationHash = requestToDiaryId[requestId];
        string memory recommendation = getRecommendationFromHash(recommendationHash);

        FHE.checkSignatures(requestId, cleartexts, proof);

        uint32 count = abi.decode(cleartexts, (uint32));
    }

    function bytes32ToUint(bytes32 b) private pure returns (uint256) {
        return uint256(b);
    }

    function getRecommendationFromHash(uint256 hash) private view returns (string memory) {
        for (uint i = 0; i < recommendationList.length; i++) {
            if (bytes32ToUint(keccak256(abi.encodePacked(recommendationList[i]))) == hash) {
                return recommendationList[i];
            }
        }
        revert("Recommendation not found");
    }
}
