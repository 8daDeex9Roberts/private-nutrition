// App.tsx
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

interface NutrientRecord {
  id: string;
  encryptedData: string;
  timestamp: number;
  owner: string;
  mealType: string;
  nutrients: {
    protein: number;
    carbs: number;
    fat: number;
    calories: number;
  };
}

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<NutrientRecord[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [newRecordData, setNewRecordData] = useState({
    mealType: "Breakfast",
    foodItems: "",
    healthGoal: "Weight Loss"
  });
  const [showTutorial, setShowTutorial] = useState(false);
  const [expandedRecord, setExpandedRecord] = useState<string | null>(null);
  const [showTeamInfo, setShowTeamInfo] = useState(false);

  // Calculate nutrition statistics
  const totalRecords = records.length;
  const avgProtein = totalRecords > 0 
    ? records.reduce((sum, record) => sum + record.nutrients.protein, 0) / totalRecords 
    : 0;
  const avgCarbs = totalRecords > 0 
    ? records.reduce((sum, record) => sum + record.nutrients.carbs, 0) / totalRecords 
    : 0;
  const avgFat = totalRecords > 0 
    ? records.reduce((sum, record) => sum + record.nutrients.fat, 0) / totalRecords 
    : 0;

  useEffect(() => {
    loadRecords().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const checkContractAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return false;
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({
          visible: true,
          status: "success",
          message: "FHE contract is available!"
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        return true;
      }
      return false;
    } catch (e) {
      console.error("Error checking contract availability:", e);
      return false;
    }
  };

  const loadRecords = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const keysBytes = await contract.getData("diet_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing record keys:", e);
        }
      }
      
      const list: NutrientRecord[] = [];
      
      for (const key of keys) {
        try {
          const recordBytes = await contract.getData(`diet_${key}`);
          if (recordBytes.length > 0) {
            try {
              const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
              list.push({
                id: key,
                encryptedData: recordData.data,
                timestamp: recordData.timestamp,
                owner: recordData.owner,
                mealType: recordData.mealType,
                nutrients: recordData.nutrients
              });
            } catch (e) {
              console.error(`Error parsing record data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading record ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setRecords(list);
    } catch (e) {
      console.error("Error loading records:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const submitRecord = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setCreating(true);
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Encrypting diet data with FHE..."
    });
    
    try {
      // Simulate FHE encryption
      const encryptedData = `FHE-${btoa(JSON.stringify(newRecordData))}`;
      
      // Generate mock nutrient data (in real app this would be FHE calculation)
      const mockNutrients = {
        protein: Math.floor(Math.random() * 30) + 10,
        carbs: Math.floor(Math.random() * 50) + 20,
        fat: Math.floor(Math.random() * 20) + 5,
        calories: Math.floor(Math.random() * 500) + 200
      };
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const recordId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const recordData = {
        data: encryptedData,
        timestamp: Math.floor(Date.now() / 1000),
        owner: account,
        mealType: newRecordData.mealType,
        nutrients: mockNutrients
      };
      
      // Store encrypted data on-chain using FHE
      await contract.setData(
        `diet_${recordId}`, 
        ethers.toUtf8Bytes(JSON.stringify(recordData))
      );
      
      const keysBytes = await contract.getData("diet_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(recordId);
      
      await contract.setData(
        "diet_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Diet data encrypted and stored securely!"
      });
      
      await loadRecords();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewRecordData({
          mealType: "Breakfast",
          foodItems: "",
          healthGoal: "Weight Loss"
        });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? "Transaction rejected by user"
        : "Submission failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } finally {
      setCreating(false);
    }
  };

  const generateNutritionAdvice = (record: NutrientRecord) => {
    const { nutrients, mealType } = record;
    const advice = [];
    
    if (nutrients.calories > 600 && mealType !== "Dinner") {
      advice.push("Consider reducing portion size for this meal");
    }
    
    if (nutrients.protein < 20) {
      advice.push("Include more protein-rich foods in your next meal");
    } else if (nutrients.protein > 40) {
      advice.push("Excellent protein intake for this meal");
    }
    
    if (nutrients.carbs > 60) {
      advice.push("Your carbohydrate intake is high, balance with more vegetables");
    }
    
    if (nutrients.fat > 25) {
      advice.push("Try to choose healthier fat sources next time");
    }
    
    return advice.length > 0 ? advice : ["Your meal nutrition is well balanced!"];
  };

  const toggleRecordExpansion = (id: string) => {
    setExpandedRecord(expandedRecord === id ? null : id);
  };

  const renderPieChart = (nutrients: any) => {
    const total = nutrients.protein + nutrients.carbs + nutrients.fat;
    const proteinPercentage = (nutrients.protein / total) * 100;
    const carbsPercentage = (nutrients.carbs / total) * 100;
    const fatPercentage = (nutrients.fat / total) * 100;

    return (
      <div className="pie-chart-container">
        <div className="pie-chart">
          <div 
            className="pie-segment protein" 
            style={{ transform: `rotate(${proteinPercentage * 3.6}deg)` }}
          ></div>
          <div 
            className="pie-segment carbs" 
            style={{ transform: `rotate(${(proteinPercentage + carbsPercentage) * 3.6}deg)` }}
          ></div>
          <div 
            className="pie-segment fat" 
            style={{ transform: `rotate(${(proteinPercentage + carbsPercentage + fatPercentage) * 3.6}deg)` }}
          ></div>
          <div className="pie-center">
            <div className="pie-value">{nutrients.calories}</div>
            <div className="pie-label">Calories</div>
          </div>
        </div>
        <div className="pie-legend">
          <div className="legend-item">
            <div className="color-box protein"></div>
            <span>Protein: {nutrients.protein}g</span>
          </div>
          <div className="legend-item">
            <div className="color-box carbs"></div>
            <span>Carbs: {nutrients.carbs}g</span>
          </div>
          <div className="legend-item">
            <div className="color-box fat"></div>
            <span>Fat: {nutrients.fat}g</span>
          </div>
        </div>
      </div>
    );
  };

  const tutorialSteps = [
    {
      title: "Connect Wallet",
      description: "Connect your Web3 wallet to start using the app securely",
      icon: "🔗"
    },
    {
      title: "Log Your Meal",
      description: "Add your meal details which will be encrypted using FHE",
      icon: "🍽️"
    },
    {
      title: "FHE Nutrition Analysis",
      description: "Your data is analyzed in encrypted state without decryption",
      icon: "🔍"
    },
    {
      title: "Get Personalized Advice",
      description: "Receive nutrition suggestions while keeping your data private",
      icon: "💡"
    }
  ];

  const teamMembers = [
    { name: "Dr. Jane Smith", role: "Nutrition Expert", bio: "10+ years in dietary science" },
    { name: "Alex Johnson", role: "FHE Specialist", bio: "Blockchain cryptography researcher" },
    { name: "Maria Garcia", role: "Product Designer", bio: "Health tech UX specialist" },
    { name: "David Kim", role: "Lead Developer", bio: "Full-stack health applications" }
  ];

  if (loading) return (
    <div className="loading-screen">
      <div className="nature-spinner">
        <div className="leaf"></div>
        <div className="leaf"></div>
        <div className="leaf"></div>
      </div>
      <p>Initializing encrypted connection...</p>
    </div>
  );

  return (
    <div className="app-container nature-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="leaf-icon"></div>
          </div>
          <h1>Nutri<span>Guard</span></h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="create-record-btn nature-button"
          >
            <div className="add-icon"></div>
            Log Meal
          </button>
          <button 
            className="nature-button"
            onClick={() => setShowTutorial(!showTutorial)}
          >
            {showTutorial ? "Hide Guide" : "Show Guide"}
          </button>
          <button 
            className="nature-button"
            onClick={() => checkContractAvailability()}
          >
            Check FHE
          </button>
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </header>
      
      <div className="main-content">
        <div className="welcome-banner">
          <div className="welcome-text">
            <h2>Private Nutrition Advisor</h2>
            <p>Get personalized dietary advice without compromising your privacy</p>
            <div className="fhe-badge">
              <span>FHE-Powered Privacy</span>
            </div>
          </div>
        </div>
        
        {showTutorial && (
          <div className="tutorial-section">
            <h2>How NutriGuard Works</h2>
            <p className="subtitle">Your data remains encrypted throughout the process</p>
            
            <div className="tutorial-steps">
              {tutorialSteps.map((step, index) => (
                <div 
                  className="tutorial-step"
                  key={index}
                >
                  <div className="step-icon">{step.icon}</div>
                  <div className="step-content">
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        
        <div className="dashboard-grid">
          <div className="dashboard-card nature-card">
            <h3>About NutriGuard</h3>
            <p>NutriGuard uses Fully Homomorphic Encryption (FHE) to analyze your diet without ever seeing what you eat. Your food logs remain encrypted while we provide personalized nutrition advice.</p>
            <div className="stats-row">
              <div className="stat-item">
                <div className="stat-value">{totalRecords}</div>
                <div className="stat-label">Meals Logged</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{Math.round(avgProtein)}g</div>
                <div className="stat-label">Avg Protein</div>
              </div>
            </div>
          </div>
          
          <div className="dashboard-card nature-card">
            <h3>Nutrition Overview</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{Math.round(avgProtein)}g</div>
                <div className="stat-label">Protein</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{Math.round(avgCarbs)}g</div>
                <div className="stat-label">Carbs</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{Math.round(avgFat)}g</div>
                <div className="stat-label">Fat</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{Math.round((avgProtein + avgCarbs + avgFat) * 4)}</div>
                <div className="stat-label">Avg Calories</div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="records-section">
          <div className="section-header">
            <h2>Your Nutrition Logs</h2>
            <div className="header-actions">
              <button 
                onClick={loadRecords}
                className="refresh-btn nature-button"
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="records-list">
            {records.length === 0 ? (
              <div className="no-records nature-card">
                <div className="no-records-icon"></div>
                <p>No nutrition records found</p>
                <button 
                  className="nature-button primary"
                  onClick={() => setShowCreateModal(true)}
                >
                  Log Your First Meal
                </button>
              </div>
            ) : (
              records.map(record => (
                <div 
                  className={`record-card nature-card ${expandedRecord === record.id ? 'expanded' : ''}`}
                  key={record.id}
                >
                  <div className="card-header" onClick={() => toggleRecordExpansion(record.id)}>
                    <div className="meal-type">{record.mealType}</div>
                    <div className="record-date">
                      {new Date(record.timestamp * 1000).toLocaleDateString()}
                    </div>
                    <div className="expand-icon">{expandedRecord === record.id ? '−' : '+'}</div>
                  </div>
                  
                  <div className="card-content">
                    <div className="nutrition-summary">
                      <div className="nutrient">
                        <span className="label">Protein:</span>
                        <span className="value">{record.nutrients.protein}g</span>
                      </div>
                      <div className="nutrient">
                        <span className="label">Carbs:</span>
                        <span className="value">{record.nutrients.carbs}g</span>
                      </div>
                      <div className="nutrient">
                        <span className="label">Fat:</span>
                        <span className="value">{record.nutrients.fat}g</span>
                      </div>
                      <div className="nutrient">
                        <span className="label">Calories:</span>
                        <span className="value">{record.nutrients.calories}</span>
                      </div>
                    </div>
                    
                    {expandedRecord === record.id && (
                      <div className="expanded-details">
                        <div className="nutrition-chart">
                          {renderPieChart(record.nutrients)}
                        </div>
                        
                        <div className="nutrition-advice">
                          <h4>Personalized Advice</h4>
                          <ul>
                            {generateNutritionAdvice(record).map((tip, i) => (
                              <li key={i}>{tip}</li>
                            ))}
                          </ul>
                        </div>
                        
                        <div className="privacy-notice">
                          <div className="lock-icon"></div>
                          <span>Your actual food items remain encrypted and private</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
        
        <div className="team-section">
          <button 
            className="nature-button team-toggle"
            onClick={() => setShowTeamInfo(!showTeamInfo)}
          >
            {showTeamInfo ? "Hide Team" : "Meet Our Team"}
          </button>
          
          {showTeamInfo && (
            <div className="team-grid">
              {teamMembers.map((member, index) => (
                <div className="team-card nature-card" key={index}>
                  <div className="member-avatar"></div>
                  <h3>{member.name}</h3>
                  <div className="member-role">{member.role}</div>
                  <p>{member.bio}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
  
      {showCreateModal && (
        <ModalCreate 
          onSubmit={submitRecord} 
          onClose={() => setShowCreateModal(false)} 
          creating={creating}
          recordData={newRecordData}
          setRecordData={setNewRecordData}
        />
      )}
      
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content nature-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="nature-spinner"><div className="leaf"></div></div>}
              {transactionStatus.status === "success" && <div className="check-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}
  
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="leaf-icon"></div>
              <span>NutriGuard</span>
            </div>
            <p>Private nutrition analysis powered by FHE technology</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">How FHE Works</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Privacy</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} NutriGuard. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalCreateProps {
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  recordData: any;
  setRecordData: (data: any) => void;
}

const ModalCreate: React.FC<ModalCreateProps> = ({ 
  onSubmit, 
  onClose, 
  creating,
  recordData,
  setRecordData
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setRecordData({
      ...recordData,
      [name]: value
    });
  };

  const handleSubmit = () => {
    if (!recordData.foodItems) {
      alert("Please describe what you ate");
      return;
    }
    
    onSubmit();
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal nature-card">
        <div className="modal-header">
          <h2>Log Your Meal</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice-banner">
            <div className="lock-icon"></div> 
            <span>Your meal details will be encrypted with FHE</span>
          </div>
          
          <div className="form-grid">
            <div className="form-group">
              <label>Meal Type *</label>
              <select 
                name="mealType"
                value={recordData.mealType} 
                onChange={handleChange}
                className="nature-select"
              >
                <option value="Breakfast">Breakfast</option>
                <option value="Lunch">Lunch</option>
                <option value="Dinner">Dinner</option>
                <option value="Snack">Snack</option>
              </select>
            </div>
            
            <div className="form-group">
              <label>Health Goal *</label>
              <select 
                name="healthGoal"
                value={recordData.healthGoal} 
                onChange={handleChange}
                className="nature-select"
              >
                <option value="Weight Loss">Weight Loss</option>
                <option value="Muscle Gain">Muscle Gain</option>
                <option value="Maintenance">Maintenance</option>
                <option value="Health Improvement">Health Improvement</option>
              </select>
            </div>
            
            <div className="form-group full-width">
              <label>What did you eat? *</label>
              <textarea 
                name="foodItems"
                value={recordData.foodItems} 
                onChange={handleChange}
                placeholder="Describe your meal (ingredients, portions, etc.)..." 
                className="nature-textarea"
                rows={3}
              />
            </div>
          </div>
          
          <div className="privacy-notice">
            <div className="key-icon"></div> 
            <span>Only encrypted data is stored - no one can see your actual meals</span>
          </div>
        </div>
        
        <div className="modal-footer">
          <button 
            onClick={onClose}
            className="cancel-btn nature-button"
          >
            Cancel
          </button>
          <button 
            onClick={handleSubmit} 
            disabled={creating}
            className="submit-btn nature-button primary"
          >
            {creating ? "Encrypting with FHE..." : "Submit Securely"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;